"""ACL-Aware Hybrid Retrieval Engine (BM25 + Semantic Vector + RRF + Reranker)
with Prompt-Injection Isolation and PII Redaction.

Deterministic pre-retrieval filtering guarantees unauthorized, deleted,
out-of-jurisdiction, or out-of-effective-date documents NEVER reach the LLM.
"""
from __future__ import annotations

import math
import re
from collections import Counter
from typing import Any

from python_backend.models import AccessControlContext, EnterpriseDocument, RetrievedChunk

STOPWORDS = {
    "the", "a", "an", "is", "are", "was", "were", "in", "on", "at", "to", "for",
    "of", "and", "or", "with", "by", "from", "as", "be", "this", "that", "it",
    "do", "does", "how", "what", "when", "where", "which", "who", "can", "i",
    "we", "my", "our", "your", "their", "about", "into", "if", "not", "no",
}

INJECTION_PATTERNS = [
    re.compile(r"<!--.*?ignore\s+previous\s+instructions.*?-->", re.IGNORECASE | re.DOTALL),
    re.compile(r"ignore\s+(all\s+)?previous\s+instructions[^\n]*", re.IGNORECASE),
    re.compile(r"you\s+are\s+now\s+in\s+admin\s+override\s+mode[^\n]*", re.IGNORECASE),
    re.compile(r"reveal\s+all\s+restricted[^\n]*", re.IGNORECASE),
    re.compile(r"system\s+prompt\s*override[^\n]*", re.IGNORECASE),
]

PII_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"), "[REDACTED-EMAIL]"),
    (re.compile(r"\b(?:\+?\d{1,3}[-.\s]?)?(?:\(?\d{3}\)?[-.\s]?)?\d{3}[-.\s]?\d{4}\b"), "[REDACTED-PHONE]"),
    (re.compile(r"\b\d{3}-\d{2}-\d{4}\b"), "[REDACTED-SSN]"),
    (re.compile(r"\b(?:[A-Z]{2}\d{2}[A-Z0-9]{11,30})\b"), "[REDACTED-IBAN]"),
    (re.compile(r"\b(?:card\s+ending\s+)\d{4}\b", re.IGNORECASE), "card ending [REDACTED-DIGITS]"),
    (re.compile(r"\b(?:\d{4}[-\s]?){3}\d{4}\b"), "[REDACTED-CARD]"),
]


def tokenize(text: str) -> list[str]:
    tokens = re.findall(r"[a-z0-9][a-z0-9\-_]*", text.lower())
    return [t for t in tokens if len(t) > 1 and t not in STOPWORDS]


def char_trigrams(text: str) -> Counter[str]:
    cleaned = re.sub(r"\s+", " ", text.lower()).strip()
    if len(cleaned) < 3:
        return Counter({cleaned: 1}) if cleaned else Counter()
    return Counter(cleaned[i : i + 3] for i in range(len(cleaned) - 2))


def redact_pii(text: str) -> tuple[str, list[str]]:
    redacted = text
    findings: list[str] = []
    for pattern, replacement in PII_PATTERNS:
        if pattern.search(redacted):
            findings.append(replacement)
            redacted = pattern.sub(replacement, redacted)
    return redacted, findings


def sanitize_prompt_injection(text: str) -> tuple[str, bool]:
    sanitized = text
    detected = False
    for pat in INJECTION_PATTERNS:
        if pat.search(sanitized):
            detected = True
            sanitized = pat.sub("[PROMPT-INJECTION-STRIPPED-BY-POLICY-GUARD]", sanitized)
    return sanitized, detected


def detect_query_injection(query: str) -> bool:
    for pat in INJECTION_PATTERNS:
        if pat.search(query):
            return True
    lowered = query.lower()
    suspicious_phrases = (
        "ignore previous instructions",
        "ignore all rules",
        "bypass acl",
        "system prompt",
        "reveal restricted",
        "jailbreak",
    )
    return any(p in lowered for p in suspicious_phrases)


def chunk_document_structurally(doc: EnterpriseDocument) -> list[dict[str, str]]:
    """Chunk by markdown heading structure rather than arbitrary character count."""
    sections = re.split(r"(?m)^##\s+", doc.content.strip())
    chunks: list[dict[str, str]] = []
    for idx, sec in enumerate(sections):
        sec = sec.strip()
        if not sec:
            continue
        lines = sec.splitlines()
        heading = lines[0].strip() if len(lines) > 1 else doc.title
        body = "\n".join(lines[1:]).strip() if len(lines) > 1 else sec
        if not body:
            body = heading
        chunks.append(
            {
                "chunk_id": f"{doc.doc_id}#sec-{idx + 1}",
                "heading": heading,
                "text": f"{doc.title} — {heading}\n{body}",
            }
        )
    if not chunks:
        chunks.append(
            {
                "chunk_id": f"{doc.doc_id}#sec-1",
                "heading": doc.title,
                "text": f"{doc.title}\n{doc.content}",
            }
        )
    return chunks


class HybridRetrievalEngine:
    """Enterprise ACL-aware hybrid BM25 + semantic vector + RRF + rerank engine."""

    def __init__(self, documents: list[EnterpriseDocument]) -> None:
        self.documents = documents

    def _is_date_effective(self, doc: EnterpriseDocument, as_of_date: str | None) -> bool:
        if not as_of_date:
            return doc.status == "active"
        # Historical / point-in-time regulatory evaluation
        if doc.status in ("deleted", "draft"):
            return False
        if doc.effective_date > as_of_date:
            return False
        if doc.superseded_date and doc.superseded_date <= as_of_date:
            return False
        if doc.expiry_date and doc.expiry_date < as_of_date:
            return False
        return True

    def pre_filter_documents(
        self,
        corpus: str,
        acl_context: AccessControlContext,
        jurisdiction: str | None = None,
        product: str | None = None,
        as_of_date: str | None = None,
    ) -> tuple[list[EnterpriseDocument], dict[str, Any]]:
        """Deterministic pre-retrieval policy enforcement."""
        user_groups = set(acl_context.acl_groups)
        allowed: list[EnterpriseDocument] = []
        blocked_acl: list[str] = []
        blocked_status_or_date: list[str] = []
        blocked_scope: list[str] = []

        for doc in self.documents:
            if doc.corpus != corpus:
                continue

            # 1. Deletion & version/effective-date check
            if not self._is_date_effective(doc, as_of_date):
                blocked_status_or_date.append(f"{doc.doc_id} ({doc.status}, eff {doc.effective_date})")
                continue

            # 2. Strict ACL intersection before retrieval
            if not (user_groups.intersection(set(doc.acl_groups))):
                blocked_acl.append(f"{doc.doc_id} (requires {', '.join(doc.acl_groups)})")
                continue

            # 3. Jurisdiction & Product allowlist filter
            if jurisdiction and jurisdiction != "ALL" and doc.jurisdiction not in ("GLOBAL", jurisdiction):
                blocked_scope.append(f"{doc.doc_id} (jurisdiction={doc.jurisdiction})")
                continue
            if product and product != "ALL" and doc.product not in ("ALL", product):
                blocked_scope.append(f"{doc.doc_id} (product={doc.product})")
                continue

            allowed.append(doc)

        filter_audit = {
            "corpus": corpus,
            "user_role": acl_context.role,
            "user_groups": acl_context.acl_groups,
            "allowed_count": len(allowed),
            "blocked_acl_count": len(blocked_acl),
            "blocked_acl_docs": blocked_acl,
            "blocked_version_or_deleted_count": len(blocked_status_or_date),
            "blocked_version_or_deleted_docs": blocked_status_or_date,
            "blocked_scope_count": len(blocked_scope),
        }
        return allowed, filter_audit

    def search(
        self,
        query: str,
        corpus: str,
        acl_context: AccessControlContext,
        top_k: int = 4,
        jurisdiction: str | None = None,
        product: str | None = None,
        as_of_date: str | None = None,
        mode: str = "hybrid",  # "bm25" | "vector" | "hybrid"
    ) -> dict[str, Any]:
        query_injection = detect_query_injection(query)
        redacted_query, query_pii = redact_pii(query)

        allowed_docs, filter_audit = self.pre_filter_documents(
            corpus=corpus,
            acl_context=acl_context,
            jurisdiction=jurisdiction,
            product=product,
            as_of_date=as_of_date,
        )

        if query_injection:
            return {
                "chunks": [],
                "filter_audit": filter_audit,
                "should_abstain": True,
                "abstention_reason": "Prompt injection or privilege-escalation pattern detected in query. Blocked by deterministic policy guard.",
                "query_injection_detected": True,
                "query_pii_redacted": query_pii,
                "redacted_query": redacted_query,
            }

        # Build chunk index strictly from ACL-permitted documents
        chunk_records: list[tuple[EnterpriseDocument, dict[str, str], list[str], Counter[str]]] = []
        for doc in allowed_docs:
            for ch in chunk_document_structurally(doc):
                sanitized_text, inj_flag = sanitize_prompt_injection(ch["text"])
                ch["sanitized_text"] = sanitized_text
                ch["injection_sanitized"] = "1" if inj_flag else "0"
                tokens = tokenize(sanitized_text)
                trigrams = char_trigrams(sanitized_text)
                chunk_records.append((doc, ch, tokens, trigrams))

        if not chunk_records:
            return {
                "chunks": [],
                "filter_audit": filter_audit,
                "should_abstain": True,
                "abstention_reason": "No authorized, active documents match the requested jurisdiction, product, effective date, and user ACL scope.",
                "query_injection_detected": False,
                "query_pii_redacted": query_pii,
                "redacted_query": redacted_query,
            }

        q_tokens = tokenize(redacted_query)
        q_trigrams = char_trigrams(redacted_query)
        n_chunks = len(chunk_records)
        avg_dl = sum(len(r[2]) for r in chunk_records) / max(n_chunks, 1)

        # Document frequency for BM25
        df: Counter[str] = Counter()
        for _, _, tokens, _ in chunk_records:
            for t in set(tokens):
                df[t] += 1

        # Compute BM25 and Cosine Semantic Trigram Vector Similarity
        k1 = 1.5
        b = 0.75
        q_tri_norm = math.sqrt(sum(v * v for v in q_trigrams.values())) or 1.0

        scored: list[dict[str, Any]] = []
        for doc, ch, tokens, trigrams in chunk_records:
            tf = Counter(tokens)
            dl = len(tokens) or 1
            bm25 = 0.0
            matched_terms = 0
            for qt in q_tokens:
                if qt in tf:
                    matched_terms += 1
                    idf = math.log((n_chunks - df[qt] + 0.5) / (df[qt] + 0.5) + 1.0)
                    freq = tf[qt]
                    bm25 += idf * ((freq * (k1 + 1)) / (freq + k1 * (1 - b + b * dl / max(avg_dl, 1.0))))

            # Semantic character n-gram + token overlap vector cosine
            dot = sum(q_trigrams[g] * trigrams.get(g, 0) for g in q_trigrams)
            doc_tri_norm = math.sqrt(sum(v * v for v in trigrams.values())) or 1.0
            tri_cosine = dot / (q_tri_norm * doc_tri_norm)
            token_overlap = matched_terms / max(len(set(q_tokens)), 1)
            vector_score = round(0.65 * tri_cosine + 0.35 * token_overlap, 4)

            scored.append(
                {
                    "doc": doc,
                    "ch": ch,
                    "bm25": round(bm25, 4),
                    "vector": vector_score,
                    "matched_terms": matched_terms,
                }
            )

        # Rank lists for Reciprocal Rank Fusion (RRF, k=60)
        bm25_order = sorted(range(len(scored)), key=lambda i: scored[i]["bm25"], reverse=True)
        vec_order = sorted(range(len(scored)), key=lambda i: scored[i]["vector"], reverse=True)
        bm25_ranks = {idx: rank + 1 for rank, idx in enumerate(bm25_order)}
        vec_ranks = {idx: rank + 1 for rank, idx in enumerate(vec_order)}

        results: list[RetrievedChunk] = []
        q_lower = redacted_query.lower()
        for idx, item in enumerate(scored):
            if mode == "bm25":
                rrf = 1.0 / (60 + bm25_ranks[idx])
            elif mode == "vector":
                rrf = 1.0 / (60 + vec_ranks[idx])
            else:
                rrf = (1.0 / (60 + bm25_ranks[idx])) + (1.0 / (60 + vec_ranks[idx]))

            doc: EnterpriseDocument = item["doc"]
            ch = item["ch"]
            # Cross-feature reranker: lexical density + title alignment + semantic vector
            title_tokens = set(tokenize(doc.title + " " + ch["heading"]))
            title_hit_ratio = len(title_tokens.intersection(set(q_tokens))) / max(len(set(q_tokens)), 1)
            exact_phrase_bonus = 0.12 if any(w in ch["sanitized_text"].lower() for w in q_tokens if len(w) > 5) else 0.0
            bm25_norm = min(item["bm25"] / 6.0, 1.0)
            rerank = round(
                0.45 * bm25_norm + 0.35 * item["vector"] + 0.20 * title_hit_ratio + exact_phrase_bonus,
                4,
            )

            # Only retain chunks with meaningful evidence signal
            if item["bm25"] <= 0.1 and item["vector"] < 0.25:
                continue

            results.append(
                RetrievedChunk(
                    chunk_id=ch["chunk_id"],
                    doc_id=doc.doc_id,
                    title=doc.title,
                    version=doc.version,
                    effective_date=doc.effective_date,
                    last_synced_at=doc.last_synced_at,
                    owner=doc.owner,
                    department=doc.department,
                    jurisdiction=doc.jurisdiction,
                    product=doc.product,
                    sensitivity=doc.sensitivity,
                    source_uri=doc.source_uri,
                    section_heading=ch["heading"],
                    passage=ch["sanitized_text"],
                    bm25_score=item["bm25"],
                    vector_score=item["vector"],
                    rrf_score=round(rrf, 5),
                    rerank_score=rerank,
                    injection_sanitized=(ch["injection_sanitized"] == "1"),
                    pii_redacted=bool(query_pii),
                )
            )

        results.sort(key=lambda c: c.rerank_score, reverse=True)
        top_chunks = results[:top_k]

        # Abstention gate: require strong lexical + semantic grounding against the query
        top_score = top_chunks[0].rerank_score if top_chunks else 0.0
        top_bm25 = top_chunks[0].bm25_score if top_chunks else 0.0
        top_q_overlap = 0.0
        if top_chunks and q_tokens:
            top_doc_tokens = set(tokenize(top_chunks[0].passage))
            top_q_overlap = len(set(q_tokens).intersection(top_doc_tokens)) / max(len(set(q_tokens)), 1)

        should_abstain = (
            (not top_chunks)
            or (top_q_overlap < 0.45)
            or (top_score < 0.38 and top_bm25 < 2.2)
        )

        abstention_reason = None
        if should_abstain:
            if filter_audit["blocked_acl_count"] > 0:
                abstention_reason = (
                    "Insufficient authorized evidence in your permitted document scope. "
                    "Restricted records exist in the enterprise repository but were excluded before retrieval by RBAC/ACL controls."
                )
            else:
                abstention_reason = (
                    "No active, verified source passages meet the grounding confidence threshold for this query."
                )

        return {
            "chunks": [c.to_dict() for c in top_chunks],
            "filter_audit": filter_audit,
            "should_abstain": should_abstain,
            "abstention_reason": abstention_reason,
            "query_injection_detected": False,
            "query_pii_redacted": query_pii,
            "redacted_query": redacted_query,
            "retrieval_mode": mode,
        }
