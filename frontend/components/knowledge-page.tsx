'use client';

import { useEffect, useState } from 'react';
import { FileText, RefreshCw, Trash2, Upload } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import {
  Article,
  createArticle,
  deleteArticle,
  getArticles,
  reindexArticle,
  uploadKnowledgeFile,
} from '@/lib/api';

export function KnowledgePage() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [file, setFile] = useState<File | null>(null);
  const [fileTitle, setFileTitle] = useState('');
  const [uploading, setUploading] = useState(false);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);

  async function loadArticles() {
    setLoading(true);
    setError('');
    try {
      setArticles(await getArticles());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load knowledge base.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadArticles();
  }, []);

  async function handleFileUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      await uploadKnowledgeFile(file, fileTitle);
      setFile(null);
      setFileTitle('');
      await loadArticles();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  }

  async function handleCreateText(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setSaving(true);
    setError('');
    try {
      await createArticle({ title: title.trim(), body: body.trim() });
      setTitle('');
      setBody('');
      await loadArticles();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save article.');
    } finally {
      setSaving(false);
    }
  }

  async function handleReindex(id: string) {
    setError('');
    try {
      await reindexArticle(id);
      await loadArticles();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reindex failed.');
    }
  }

  async function handleDelete(id: string) {
    setError('');
    try {
      await deleteArticle(id);
      setArticles((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  }

  return (
    <AppShell
      title="Knowledge Base"
      subtitle="Upload PDF, DOCX, or TXT files or add manual articles to power cited AI replies."
    >
      <div className="od-stack">
        {error && <div className="od-error">{error}</div>}

        <div className="od-grid-2">
          <form onSubmit={handleFileUpload} className="od-card od-stack">
            <div className="od-actions">
              <Upload size={17} color="#818cf8" />
              <strong>Upload Document (PDF / DOCX / TXT)</strong>
            </div>
            <input
              type="text"
              className="od-input"
              value={fileTitle}
              onChange={(e) => setFileTitle(e.target.value)}
              placeholder="Custom title (optional)"
            />
            <input
              type="file"
              accept=".pdf,.docx,.txt,.md"
              className="od-input"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
            <div>
              <button type="submit" className="button button-primary" disabled={!file || uploading}>
                {uploading ? 'Extracting & indexing...' : 'Upload & Index'}
              </button>
            </div>
          </form>

          <form onSubmit={handleCreateText} className="od-card od-stack">
            <div className="od-actions">
              <FileText size={17} color="#818cf8" />
              <strong>Add Text Article</strong>
            </div>
            <input
              required
              type="text"
              className="od-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Article title"
            />
            <textarea
              required
              rows={4}
              className="od-textarea"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Paste refund policy, FAQ, or troubleshooting guide..."
            />
            <div>
              <button type="submit" className="button button-secondary" disabled={saving}>
                {saving ? 'Indexing...' : 'Save & Index Article'}
              </button>
            </div>
          </form>
        </div>

        <div className="od-card od-table-wrap">
          <table className="od-table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Type</th>
                <th>Status</th>
                <th>Chunks</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: 28 }}>
                    Loading knowledge documents...
                  </td>
                </tr>
              ) : articles.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: 28, opacity: 0.7 }}>
                    No documents yet. Upload a PDF/DOCX/TXT file or add an article above.
                  </td>
                </tr>
              ) : (
                articles.map((article) => (
                  <tr key={article.id}>
                    <td>
                      <strong>{article.title}</strong>
                      {article.error_message && (
                        <div style={{ color: '#fb7185', fontSize: 12 }}>{article.error_message}</div>
                      )}
                    </td>
                    <td className="od-muted" style={{ textTransform: 'uppercase' }}>{article.source_type}</td>
                    <td><span className={`od-badge ${article.status}`}>{article.status}</span></td>
                    <td>{article.chunk_count}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div className="od-actions" style={{ justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="od-icon-btn"
                          onClick={() => handleReindex(article.id)}
                          title="Reindex"
                        >
                          <RefreshCw size={15} />
                        </button>
                        <button
                          type="button"
                          className="od-icon-btn danger"
                          onClick={() => handleDelete(article.id)}
                          title="Delete"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
