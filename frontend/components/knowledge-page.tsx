"use client";

import { useEffect, useState } from "react";
import { BookOpen, FileText, MoreHorizontal, Plus, Search, Sparkles, UploadCloud, X } from "lucide-react";
import { AppShell } from "./app-shell";
import { createArticle, getArticles, type Article } from "@/lib/api";

type Doc = { name: string; size: string; updated: string; status: "Indexed" | "Processing"; };
const initialDocs: Doc[] = [
  { name: "Refund & Returns Policy.pdf", size: "2.4 MB", updated: "Today, 10:42 AM", status: "Indexed" },
  { name: "Shipping Guidelines.pdf", size: "1.8 MB", updated: "Yesterday, 4:15 PM", status: "Indexed" },
  { name: "Product Warranty Handbook.pdf", size: "3.1 MB", updated: "Dec 18, 2026", status: "Indexed" },
  { name: "Frequently Asked Questions.docx", size: "840 KB", updated: "Dec 15, 2026", status: "Indexed" }
];

export function KnowledgePage() {
  const [docs, setDocs] = useState<Doc[]>(initialDocs);
  const [search, setSearch] = useState("");
  const [title, setTitle] = useState(""); const [body, setBody] = useState(""); const [notice, setNotice] = useState("");
  useEffect(() => { getArticles().then((items: Article[]) => setDocs(items.map(a => ({name:a.title, size:`${a.body.length} characters`, updated:new Date(a.updated_at).toLocaleDateString(), status:'Indexed'})))).catch(()=>setNotice('Start the API to save your private knowledge.')) }, []);
  async function saveArticle(e: React.FormEvent) { e.preventDefault(); try { const article = await createArticle({title, body}); setDocs(current => [{name:article.title,size:`${article.body.length} characters`,updated:'Just now',status:'Indexed'},...current]); setTitle('');setBody('');setNotice('Article added to your AI knowledge base.'); } catch { setNotice('Could not save article. Please sign in and try again.'); } }

  return (
    <AppShell title="Knowledge base" subtitle="Give your AI assistant trusted company knowledge to answer from.">
      <div className="knowledge-banner">
        <div className="knowledge-banner-icon"><Sparkles size={22}/></div>
        <div><strong>Your AI learns from your content</strong><p>Add policies, product guides, and FAQs to your organization’s private retrieval context. AI drafts only use articles from your workspace.</p></div>
      </div>
      <div className="knowledge-grid">
        <section className="panel upload-panel">
          <div className="upload-icon"><UploadCloud size={25}/></div>
          <h2>Add a knowledge article</h2><p>Use clear titles and accurate answers for stronger AI suggestions.</p>
          <form className="knowledge-form" onSubmit={saveArticle}><input required placeholder="Article title" value={title} onChange={e=>setTitle(e.target.value)}/><textarea required placeholder="Write the policy, FAQ, or guidance…" value={body} onChange={e=>setBody(e.target.value)}/><button className="button button-primary"><Plus size={15}/> Save article</button></form>
        </section>
        <section className="panel knowledge-tip">
          <span className="tip-icon"><BookOpen size={19}/></span>
          <h3>Tips for better AI answers</h3>
          <ul><li>Keep policies up to date.</li><li>Use clear headings and short sections.</li><li>Upload separate files for different topics.</li><li>Remove outdated or duplicate documents.</li></ul>
        </section>
      </div>
      {notice && <p className="api-notice">{notice}</p>}
      <section className="panel documents-panel">
        <div className="panel-header"><div><h2>Company documents <span className="count-pill">{docs.length}</span></h2><p>Documents available to your AI assistant</p></div><label className="table-search"><Search size={15}/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search documents..."/></label></div>
        <div className="document-list">
          {docs.filter((doc) => doc.name.toLowerCase().includes(search.toLowerCase())).map((doc) => <div className="document-row" key={doc.name}>
            <span className="file-icon"><FileText size={19}/></span><div className="document-copy"><strong>{doc.name}</strong><span>{doc.size} · Updated {doc.updated}</span></div><span className={`doc-status ${doc.status === "Indexed" ? "indexed" : "processing"}`}><i/>{doc.status}</span><button className="icon-button subtle-button" aria-label={`More options for ${doc.name}`}><MoreHorizontal size={17}/></button>
          </div>)}
        </div>
      </section>
    </AppShell>
  );
}
