import json
import math
import os
import re
from typing import List, Tuple

from django.conf import settings
from docx import Document
from pypdf import PdfReader

from .models import AIReplyLog, KnowledgeArticle, KnowledgeChunk, Ticket


STOPWORDS = {
    'the', 'is', 'in', 'at', 'of', 'on', 'and', 'a', 'to', 'for', 'with',
    'that', 'this', 'it', 'be', 'as', 'are', 'was', 'or', 'an', 'my', 'your',
    'you', 'we', 'i', 'me', 'our', 'please', 'hi', 'hello', 'thanks',
}


def _openai_client():
    api_key = getattr(settings, 'OPENAI_API_KEY', '') or os.getenv('OPENAI_API_KEY', '')
    if not api_key:
        return None
    from openai import OpenAI

    base_url = getattr(settings, 'OPENAI_BASE_URL', '') or os.getenv('OPENAI_BASE_URL', '')
    if base_url:
        return OpenAI(api_key=api_key, base_url=base_url)
    return OpenAI(api_key=api_key)


def extract_text_from_file(file_path: str, source_type: str) -> str:
    if source_type == KnowledgeArticle.SOURCE_PDF:
        reader = PdfReader(file_path)
        pages = [page.extract_text() or '' for page in reader.pages]
        return '\n\n'.join(p.strip() for p in pages if p.strip())

    if source_type == KnowledgeArticle.SOURCE_DOCX:
        doc = Document(file_path)
        paragraphs = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
        return '\n\n'.join(paragraphs)

    with open(file_path, 'r', encoding='utf-8', errors='ignore') as handle:
        return handle.read().strip()


def chunk_text(text: str, chunk_size: int = 900, overlap: int = 150) -> List[str]:
    cleaned = re.sub(r'\s+', ' ', (text or '')).strip()
    if not cleaned:
        return []
    if len(cleaned) <= chunk_size:
        return [cleaned]

    chunks = []
    start = 0
    length = len(cleaned)
    while start < length:
        end = min(start + chunk_size, length)
        if end < length:
            boundary = cleaned.rfind(' ', start + int(chunk_size * 0.6), end)
            if boundary > start:
                end = boundary
        piece = cleaned[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= length:
            break
        start = max(end - overlap, start + 1)
    return chunks


def _embed_texts(texts: List[str]) -> List[List[float]]:
    client = _openai_client()
    model = (getattr(settings, 'OPENAI_EMBEDDING_MODEL', '') or os.getenv('OPENAI_EMBEDDING_MODEL', '')).strip()
    if not client or not texts or not model:
        return [[] for _ in texts]

    embeddings: List[List[float]] = []
    batch_size = 64
    try:
        for i in range(0, len(texts), batch_size):
            batch = texts[i:i + batch_size]
            response = client.embeddings.create(model=model, input=batch)
            embeddings.extend([item.embedding for item in response.data])
    except Exception:
        return [[] for _ in texts]
    return embeddings


def index_article(article: KnowledgeArticle) -> KnowledgeArticle:
    article.status = KnowledgeArticle.STATUS_PROCESSING
    article.error_message = ''
    article.save(update_fields=['status', 'error_message', 'updated_at'])

    try:
        text = article.body or ''
        if article.file and article.source_type != KnowledgeArticle.SOURCE_TEXT:
            text = extract_text_from_file(article.file.path, article.source_type)
            article.body = text

        pieces = chunk_text(text)
        if not pieces:
            raise ValueError('No readable text could be extracted from this document.')

        embeddings = _embed_texts(pieces)

        article.chunks.all().delete()
        KnowledgeChunk.objects.bulk_create([
            KnowledgeChunk(
                organization=article.organization,
                article=article,
                chunk_index=idx,
                content=piece,
                embedding=embeddings[idx] if idx < len(embeddings) else [],
            )
            for idx, piece in enumerate(pieces)
        ])

        article.chunk_count = len(pieces)
        article.status = KnowledgeArticle.STATUS_INDEXED
        article.save(update_fields=['body', 'chunk_count', 'status', 'updated_at'])
    except Exception as exc:
        article.status = KnowledgeArticle.STATUS_FAILED
        article.error_message = str(exc)
        article.chunk_count = 0
        article.save(update_fields=['status', 'error_message', 'chunk_count', 'updated_at'])

    return article


def _cosine_similarity(vec_a: List[float], vec_b: List[float]) -> float:
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    dot = sum(a * b for a, b in zip(vec_a, vec_b))
    norm_a = math.sqrt(sum(a * a for a in vec_a))
    norm_b = math.sqrt(sum(b * b for b in vec_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def _keyword_score(query: str, text: str) -> float:
    q_terms = {w for w in re.findall(r'[a-z0-9]+', query.lower()) if w not in STOPWORDS and len(w) > 2}
    if not q_terms:
        return 0.0
    t_terms = set(re.findall(r'[a-z0-9]+', text.lower()))
    overlap = len(q_terms & t_terms)
    return overlap / max(len(q_terms), 1)


def retrieve_relevant_chunks(organization, query: str, top_k: int = 4) -> Tuple[List[Tuple[KnowledgeChunk, float]], str]:
    chunks = list(
        KnowledgeChunk.objects.select_related('article').filter(
            organization=organization,
            article__status=KnowledgeArticle.STATUS_INDEXED,
        )
    )
    if not chunks:
        return [], 'none'

    has_embeddings = any(bool(c.embedding) for c in chunks)
    client = _openai_client()

    if client and has_embeddings:
        q_emb = _embed_texts([query])[0]
        if q_emb:
            scored = [
                (chunk, _cosine_similarity(q_emb, chunk.embedding))
                for chunk in chunks
                if chunk.embedding
            ]
            scored.sort(key=lambda item: item[1], reverse=True)
            return scored[:top_k], 'vector'

    scored = [(chunk, _keyword_score(query, f'{chunk.article.title} {chunk.content}')) for chunk in chunks]
    scored.sort(key=lambda item: item[1], reverse=True)
    return [item for item in scored[:top_k] if item[1] > 0], 'keyword'


def generate_cited_reply(ticket: Ticket, user=None) -> AIReplyLog:
    public_messages = list(ticket.messages.filter(is_internal=False).order_by('created_at'))
    conversation_lines = [f'Subject: {ticket.subject}']
    for msg in public_messages[-8:]:
        role = 'Agent' if msg.author_id else ticket.requester_name
        conversation_lines.append(f'{role}: {msg.body}')
    query = '\n'.join(conversation_lines)

    ranked_chunks, retrieval_mode = retrieve_relevant_chunks(ticket.organization, query, top_k=4)

    citations = []
    context_blocks = []
    for idx, (chunk, score) in enumerate(ranked_chunks, start=1):
        citations.append({
            'id': idx,
            'article_id': str(chunk.article_id),
            'title': chunk.article.title,
            'source_type': chunk.article.source_type,
            'chunk_index': chunk.chunk_index,
            'excerpt': chunk.content[:240] + ('...' if len(chunk.content) > 240 else ''),
            'score': round(float(score), 3),
        })
        context_blocks.append(f'[{idx}] Source: {chunk.article.title}\n{chunk.content}')

    top_score = ranked_chunks[0][1] if ranked_chunks else 0.0
    confidence = round(min(max(float(top_score), 0.15 if ranked_chunks else 0.1), 0.98), 2)

    client = _openai_client()
    model_name = getattr(settings, 'OPENAI_MODEL', '') or os.getenv('OPENAI_MODEL', 'llama-3.3-70b-versatile')
    draft = ''
    source_mode = 'fallback'

    if client:
        source_mode = 'openai'
        context_text = '\n\n'.join(context_blocks) if context_blocks else 'No matching knowledge base sources found.'
        system_prompt = (
            'You are OrbitDesk, a concise and empathetic customer support assistant. '
            'Draft a ready-to-send reply to the customer using ONLY the provided knowledge base sources. '
            'Cite factual claims inline with [1], [2], etc. matching the source numbers. '
            'If the sources do not fully answer the question, be transparent and say what an agent should verify. '
            'Return valid JSON with keys: "draft" (string) and "confidence" (number between 0 and 1).'
        )
        user_prompt = (
            f'Customer Ticket:\n{query}\n\n'
            f'Knowledge Base Context:\n{context_text}'
        )
        try:
            completion = client.chat.completions.create(
                model=model_name,
                temperature=0.2,
                response_format={'type': 'json_object'},
                messages=[
                    {'role': 'system', 'content': system_prompt},
                    {'role': 'user', 'content': user_prompt},
                ],
            )
            parsed = json.loads(completion.choices[0].message.content or '{}')
            draft = (parsed.get('draft') or '').strip()
            if isinstance(parsed.get('confidence'), (int, float)):
                confidence = round(min(max(float(parsed['confidence']), 0.0), 1.0), 2)
        except Exception:
            source_mode = 'fallback'

    if not draft:
        if ranked_chunks:
            best = citations[0]
            draft = (
                f'Hi {ticket.requester_name},\n\n'
                f'Thanks for reaching out about "{ticket.subject}". Based on our documentation '
                f'({best["title"]} [1]), here is the relevant information:\n\n'
                f'{ranked_chunks[0][0].content[:420].strip()}\n\n'
                f'Please let us know if you need any further help!'
            )
        else:
            draft = (
                f'Hi {ticket.requester_name},\n\n'
                f'Thanks for contacting us about "{ticket.subject}". I am reviewing this now and will '
                f'follow up with an update shortly.'
            )

    return AIReplyLog.objects.create(
        organization=ticket.organization,
        ticket=ticket,
        user=user,
        draft=draft,
        citations=citations,
        confidence=confidence,
        model=model_name if source_mode == 'openai' else f'fallback-{retrieval_mode}',
        source_mode=source_mode,
    )
