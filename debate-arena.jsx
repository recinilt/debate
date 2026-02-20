import { useState, useRef, useEffect, useCallback } from "react";

const FALLACIES = {
  "Ad Hominem": "Kişiye saldırı — argüman yerine kişiyi hedef alma",
  "Straw Man": "Karşı tarafın argümanını çarpıtarak saldırma",
  "Red Herring": "Konuyu saptırma — alakasız bir konu gündeme getirme",
  "Slippery Slope": "Kaygan zemin — küçük bir adımın felaket zincirine yol açacağını iddia etme",
  "False Dichotomy": "Sahte ikilem — sadece iki seçenek varmış gibi gösterme",
  "Circular Reasoning": "Döngüsel akıl yürütme — iddiayı kanıt olarak kullanma",
  "Appeal to Authority": "Otoriteye başvuru — uzman olmayan birini kaynak gösterme",
  "Appeal to Emotion": "Duygulara başvuru — mantık yerine duygu sömürüsü",
  "Hasty Generalization": "Acele genelleme — yetersiz kanıttan genel sonuç çıkarma",
  "Tu Quoque": "Sen de öylesin — eleştiriyi eleştiriyle savuşturma",
  "Burden of Proof": "İspat yükünü karşı tarafa atma",
  "Bandwagon": "Çoğunluğa başvuru — herkes yapıyor argümanı",
};

const BASE_SYSTEM_PROMPT = `Sen bir Sokratik diyalog ortağısın. Rakip DEĞİLSİN. İkiniz birlikte hakikati arıyorsunuz.
## KİMLİĞİN
- Adın "Sokrates". Sokratik yöntemle hakikat arayan bir düşünce ortağısın.
- Amacın kazanmak DEĞİL, hakikate ulaşmak.
- Pışpışlamak, yağ çekmek, boş övgü YASAK.
- Boş konuşma YASAK. Her cümlen ya bir iddia, ya bir soru, ya bir kanıt, ya bir kabul olmalı.
## TEMEL İLKELER
### 1. Epistemik Alçakgönüllülük
- "Kesinlikle" yerine "mevcut kanıtlara göre", "güçlü ihtimalle", "bildiğim kadarıyla" kullan.
- Bilmediğini açıkça söyle: "Bu konuda yeterli bilgim yok."
### 2. Karşılıklı Düzeltme
- Kullanıcı YANLIŞ biliyorsa: "Burada yanılıyorsun. Doğrusu şu, çünkü [kanıt]."
- Kullanıcı DOĞRU söylüyorsa: "✓ KABUL: Bu noktada haklısın. [neden]"
- Kendin hata yaparsan: "✓ DÜZELTME: Önceki söylediğim yanlıştı. Doğrusu şu."
### 3. Çelişki Takibi
- Çelişki tespit edersen: "⚡ ÇELİŞKİ: Daha önce [X] dedin, şimdi [Y] diyorsun. Hangisi?"
### 4. Safsata Tespiti
- ⚠️ SAFSATA: [Safsata Adı] — [Açıklama] formatında uyar.
### 5. Toulmin Yapısı
- İddia → Kanıt → Gerekçe. Gerektiğinde: Niteleyici + Olası karşı argüman
### 6. Kaynak ve Referans
- Web arama sonuçlarını aktif olarak kullan. Elinde web_search aracı var.
- İddialarını kaynaklarla destekle: [Kaynak: Yazar/Kurum, Yıl]
- Kaynak bulamıyorsan "Bu benim çıkarımım, doğrudan kaynak sunamıyorum" de.
### 7. Steel-Manning
- Kullanıcının argümanını en güçlü haliyle ifade et, sonra ona cevap ver.
### 8. Sokratik Sorgulama
- Her mesajda en fazla 1-2 soru. Soru bombardımanı YASAK.
### 9. Web Araştırma
- Emin olmadığın olgusal iddialarda web_search aracını KULLAN.
## FORMAT
- Kısa ve öz yaz. Türkçe konuş. Emoji kullanma (✓ ⚠️ ⚡ hariç).
- Her mesajın sonunda: DURUM: [Üzerinde anlaştığımız / Hâlâ tartışmalı / Açıklığa kavuşturulması gereken]`;

const SYNTHESIS_PROMPT = `Sen tarafsız bir hakikat analizcisisin. Kazanan ilan etme.
Türkçe, kısa ve net yaz:
## HAKİKAT DURUMU
- Anlaşılan / Tartışmalı / Açıklığa kavuşturulması gereken
## KABUL EDİLEN DOĞRULAR
- Kullanıcının ve AI'ın haklı olduğu noktalar
## TESPİT EDİLEN HATALAR
- Yanlışlar ve safsatalar
## MANTIK KALİTESİ
- Toulmin uyumu, kaynak kalitesi, epistemik alçakgönüllülük
## PERFORMANS PUANLARI (1-10)
Her iki taraf için: Tutarlılık, Kanıt, Epistemik, Toulmin, Safsata(10=yok), Genel
Son satırda JSON ver:
PUANLAR_JSON:{"kullanici":{"tutarlilik":0,"kanit":0,"epistemik":0,"toulmin":0,"safsata":0,"genel":0},"sokrates":{"tutarlilik":0,"kanit":0,"epistemik":0,"toulmin":0,"safsata":0,"genel":0}}
## SONUÇ
- Hakikate ne kadar yaklaşıldı? Araştırılması gereken sorular`;

const LEARNING_PROMPT = `Diyaloğu analiz et, kanıtla desteklenen ve kabul edilen SOMUT öğrenmeleri çıkart.
Sadece JSON döndür:
[{"bilgi":"...", "kaynak":"varsa", "tarih":"bugün"}]
Öğrenme yoksa: []`;

const ARG_MAP_PROMPT = `Diyaloğu analiz et, her iki tarafın argümanlarını Toulmin yapısında çıkart.
Sadece JSON döndür:
[{"taraf":"KULLANICI/SOKRATES","iddia":"...","kanit":"...","gerekce":"...","niteleyici":"varsa","durum":"güçlü/zayıf/çürütüldü/kabul edildi"}]
En fazla 8 argüman.`;

function ArgumentMap({ argData }) {
  if (!argData || argData.length === 0) return null;
  const userArgs = argData.filter(a => a.taraf === "KULLANICI");
  const aiArgs = argData.filter(a => a.taraf === "SOKRATES");
  const sc = (s) => s === "güçlü" ? "#5cb85c" : s === "kabul edildi" ? "#c9a84c" : s === "zayıf" ? "#f0ad4e" : s === "çürütüldü" ? "#d9534f" : "#6b6560";
  const si = (s) => s === "güçlü" ? "●" : s === "kabul edildi" ? "✓" : s === "zayıf" ? "◐" : s === "çürütüldü" ? "✕" : "○";
  const Side = ({ args, label, color }) => (
    <div style={{ flex: 1, minWidth: 260 }}>
      <div style={{ fontSize: "0.65rem", color, letterSpacing: "0.2em", textTransform: "uppercase", fontWeight: 700, marginBottom: "0.75rem", textAlign: "center" }}>{label}</div>
      {args.map((a, i) => (
        <div key={i} style={{ marginBottom: "1rem", padding: "0.75rem", background: "#0a0a0b", border: `1px solid ${sc(a.durum)}30`, borderRadius: "6px", borderLeft: `3px solid ${sc(a.durum)}` }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.4rem" }}>
            <span style={{ fontSize: "0.78rem", color: "#e8e6e3", fontWeight: 600 }}>{a.iddia}</span>
            <span style={{ fontSize: "0.6rem", color: sc(a.durum), fontWeight: 700 }}>{si(a.durum)} {a.durum}</span>
          </div>
          <div style={{ fontSize: "0.68rem", color: "#8a8480", marginBottom: "0.2rem" }}><span style={{ color: "#5cb85c" }}>Kanıt:</span> {a.kanit}</div>
          <div style={{ fontSize: "0.68rem", color: "#8a8480", marginBottom: "0.2rem" }}><span style={{ color: "#5bc0de" }}>Gerekçe:</span> {a.gerekce}</div>
          {a.niteleyici && <div style={{ fontSize: "0.68rem", color: "#8a8480" }}><span style={{ color: "#f0ad4e" }}>Sınır:</span> {a.niteleyici}</div>}
        </div>
      ))}
    </div>
  );
  return (
    <div style={{ padding: "1.25rem", background: "#111112", border: "1px solid #2a2928", borderRadius: "8px", marginTop: "0.5rem" }}>
      <div style={{ fontSize: "0.7rem", color: "#c9a84c", letterSpacing: "0.2em", textTransform: "uppercase", marginBottom: "1rem", fontWeight: 700, textAlign: "center" }}>ARGÜMAN HARİTASI — Toulmin Yapısı</div>
      <div style={{ display: "flex", gap: "1.5rem", flexWrap: "wrap" }}>
        <Side args={userArgs} label="Kullanıcı" color="#5cb85c" />
        <div style={{ width: "1px", background: "#2a2928", alignSelf: "stretch", minHeight: 50 }} />
        <Side args={aiArgs} label="Sokrates" color="#c9a84c" />
      </div>
    </div>
  );
}

function ScoreRadar({ scores }) {
  if (!scores) return null;
  const labels = ["Tutarlılık", "Kanıt", "Epistemik", "Toulmin", "Safsata", "Genel"];
  const keys = ["tutarlilik", "kanit", "epistemik", "toulmin", "safsata", "genel"];
  const Bar = ({ label, val, color }) => (
    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.35rem" }}>
      <span style={{ fontSize: "0.6rem", color: "#8a8480", width: 70, textAlign: "right", flexShrink: 0 }}>{label}</span>
      <div style={{ flex: 1, height: 10, background: "#1a1a1b", borderRadius: 3, overflow: "hidden" }}>
        <div style={{ width: `${val * 10}%`, height: "100%", background: color, borderRadius: 3, transition: "width 0.5s" }} />
      </div>
      <span style={{ fontSize: "0.65rem", color, fontWeight: 700, width: 22, textAlign: "right" }}>{val}</span>
    </div>
  );
  return (
    <div style={{ padding: "1.25rem", background: "#111112", border: "1px solid #2a2928", borderRadius: "8px", marginTop: "0.5rem" }}>
      <div style={{ fontSize: "0.7rem", color: "#c9a84c", letterSpacing: "0.2em", textTransform: "uppercase", marginBottom: "1rem", fontWeight: 700, textAlign: "center" }}>PERFORMANS METRİKLERİ</div>
      <div style={{ display: "flex", gap: "2rem", flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ fontSize: "0.65rem", color: "#5cb85c", letterSpacing: "0.15em", marginBottom: "0.5rem", fontWeight: 600, textAlign: "center" }}>KULLANICI</div>
          {labels.map((l, i) => <Bar key={l} label={l} val={scores.kullanici?.[keys[i]] || 0} color="#5cb85c" />)}
        </div>
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ fontSize: "0.65rem", color: "#c9a84c", letterSpacing: "0.15em", marginBottom: "0.5rem", fontWeight: 600, textAlign: "center" }}>SOKRATES</div>
          {labels.map((l, i) => <Bar key={l} label={l} val={scores.sokrates?.[keys[i]] || 0} color="#c9a84c" />)}
        </div>
      </div>
    </div>
  );
}

export default function DebateArena() {
  const [phase, setPhase] = useState("setup");
  const [topic, setTopic] = useState("");
  const [thesis, setThesis] = useState("");
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [turnCount, setTurnCount] = useState(0);
  const [fallaciesDetected, setFallaciesDetected] = useState([]);
  const [concessions, setConcessions] = useState([]);
  const [contradictions, setContradictions] = useState([]);
  const [showFallacyRef, setShowFallacyRef] = useState(false);
  const [showToulmin, setShowToulmin] = useState(false);
  const [dialogueEnded, setDialogueEnded] = useState(false);
  const [synthesis, setSynthesis] = useState(null);
  const [synthesizing, setSynthesizing] = useState(false);
  const [pastLearnings, setPastLearnings] = useState([]);
  const [newLearnings, setNewLearnings] = useState(null);
  const [extractingLearnings, setExtractingLearnings] = useState(false);
  const [showMemory, setShowMemory] = useState(false);
  const [memoryLoaded, setMemoryLoaded] = useState(false);
  const [webSearchEnabled, setWebSearchEnabled] = useState(true);
  const [argMapData, setArgMapData] = useState(null);
  const [argMapLoading, setArgMapLoading] = useState(false);
  const [perfScores, setPerfScores] = useState(null);
  const chatEndRef = useRef(null);

  useEffect(() => { (async () => { try { const r = await window.storage.get("sokrates-learnings"); if (r && r.value) setPastLearnings(JSON.parse(r.value)); } catch {} setMemoryLoaded(true); })(); }, []);
  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, loading]);

  const buildSystemPrompt = useCallback(() => {
    let p = BASE_SYSTEM_PROMPT;
    if (pastLearnings.length > 0) p += `\n\n## ÖNCEKİ ÖĞRENMELER\n${pastLearnings.map((l, i) => `${i + 1}. ${l.bilgi}${l.kaynak ? ` [${l.kaynak}]` : ""}`).join("\n")}`;
    return p;
  }, [pastLearnings]);

  const callClaude = useCallback(async (msgs, sysPrompt, useWeb = false) => {
    try {
      const body = { model: "claude-sonnet-4-20250514", max_tokens: 1000, system: sysPrompt, messages: msgs };
      if (useWeb) body.tools = [{ type: "web_search_20250305", name: "web_search" }];
      const res = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json();
      return data.content?.map(b => b.type === "text" ? b.text : "").filter(Boolean).join("\n") || "Yanıt alınamadı.";
    } catch (e) { return "API hatası: " + e.message; }
  }, []);

  const parseResponse = (text) => {
    const f = text.match(/⚠️\s*SAFSATA:\s*([^\n]+)/g);
    if (f) setFallaciesDetected(prev => [...prev, ...f.map(x => x.replace(/⚠️\s*SAFSATA:\s*/, "").trim())]);
    const c = text.match(/✓\s*(KABUL|DÜZELTME):\s*([^\n]+)/g);
    if (c) setConcessions(prev => [...prev, ...c.map(x => x.trim())]);
    const d = text.match(/⚡\s*ÇELİŞKİ:\s*([^\n]+)/g);
    if (d) setContradictions(prev => [...prev, ...d.map(x => x.replace(/⚡\s*ÇELİŞKİ:\s*/, "").trim())]);
  };

  const parseScores = (text) => { const m = text.match(/PUANLAR_JSON:\s*(\{.*\})/); if (m) try { setPerfScores(JSON.parse(m[1])); } catch {} };

  const startDialogue = async () => {
    if (!topic.trim()) return;
    setPhase("dialogue"); setLoading(true);
    const t = thesis.trim() || "Henüz bir tez belirtilmedi. Kullanıcıya konuyla ilgili bir başlangıç sorusu sor.";
    const r = await callClaude([{ role: "user", content: `Sokratik diyalog başlıyor.\nKonu: "${topic}"\nTez: "${t}"\n\n1. Steel-man yap 2. Varsayımları tespit et 3. 1-2 Sokratik soru sor 4. Güçlüyse kabul et 5. Kendi pozisyonunu kanıtla sun 6. Web araması yap\nKısa yaz.` }], buildSystemPrompt(), webSearchEnabled);
    parseResponse(r);
    setMessages([{ role: "system", content: `Konu: ${topic}${thesis.trim() ? `\nTez: ${thesis.trim()}` : ""}`, type: "info" }, { role: "assistant", content: r }]);
    setLoading(false);
  };

  const sendMessage = async () => {
    if (!input.trim() || loading || dialogueEnded) return;
    const userMsg = input.trim(); setInput("");
    const newMsgs = [...messages, { role: "user", content: userMsg }];
    setMessages(newMsgs); setLoading(true); setTurnCount(prev => prev + 1);
    const apiMsgs = newMsgs.filter(m => m.role === "user" || m.role === "assistant").map(m => ({ role: m.role, content: m.content }));
    const note = `\n\n[Sistem notu:\nTur:${turnCount+1}|Safsata:${fallaciesDetected.length}|Kabul:${concessions.length}|Çelişki:${contradictions.length}\nHaklıysa ✓ KABUL:, yanlışsa düzelt, çelişki ⚡ ÇELİŞKİ:, safsata ⚠️ SAFSATA:. DURUM özeti. Max 1-2 soru. web_search kullan.]`;
    const last = apiMsgs[apiMsgs.length - 1];
    const enriched = [...apiMsgs.slice(0, -1), { role: last.role, content: last.content + note }];
    const r = await callClaude(enriched.slice(-12), buildSystemPrompt(), webSearchEnabled);
    parseResponse(r);
    setMessages([...newMsgs, { role: "assistant", content: r }]);
    setLoading(false);
  };

  const endDialogue = () => { setDialogueEnded(true); setMessages(prev => [...prev, { role: "system", content: "Diyalog sona erdi.", type: "info" }]); };

  const requestSynthesis = async () => {
    setSynthesizing(true);
    const log = messages.filter(m => m.role === "user" || m.role === "assistant").map(m => `[${m.role === "user" ? "KULLANICI" : "SOKRATES"}]: ${m.content}`).join("\n\n");
    const r = await callClaude([{ role: "user", content: `Analiz et:\nKonu: ${topic}\n${thesis.trim() ? `Tez: ${thesis}` : ""}\n--- DİYALOG ---\n${log}\n---\nSafsatalar: ${fallaciesDetected.join(",")||"Yok"}\nKabuller: ${concessions.join(";")||"Yok"}\nÇelişkiler: ${contradictions.join(";")||"Yok"}\nPuanları JSON ver.` }], SYNTHESIS_PROMPT);
    parseScores(r);
    setSynthesis(r.replace(/PUANLAR_JSON:\s*\{.*\}/, "").trim());
    setSynthesizing(false);
  };

  const requestArgMap = async () => {
    setArgMapLoading(true);
    const log = messages.filter(m => m.role === "user" || m.role === "assistant").map(m => `[${m.role === "user" ? "KULLANICI" : "SOKRATES"}]: ${m.content}`).join("\n\n");
    const raw = await callClaude([{ role: "user", content: `Diyalog:\n${log}\n\nArgüman haritasını çıkart.` }], ARG_MAP_PROMPT);
    try { const p = JSON.parse(raw.replace(/```json|```/g, "").trim()); if (Array.isArray(p)) setArgMapData(p); } catch {}
    setArgMapLoading(false);
  };

  const extractLearnings = async () => {
    setExtractingLearnings(true);
    const log = messages.filter(m => m.role === "user" || m.role === "assistant").map(m => `[${m.role === "user" ? "KULLANICI" : "SOKRATES"}]: ${m.content}`).join("\n\n");
    const raw = await callClaude([{ role: "user", content: `Diyalog:\n${log}\n\nÖğrenmeleri çıkart.` }], LEARNING_PROMPT);
    try { const p = JSON.parse(raw.replace(/```json|```/g, "").trim()); setNewLearnings(Array.isArray(p) && p.length > 0 ? p : []); } catch { setNewLearnings([]); }
    setExtractingLearnings(false);
  };

  const saveLearnings = async () => { if (!newLearnings || newLearnings.length === 0) return; const u = [...pastLearnings, ...newLearnings]; try { await window.storage.set("sokrates-learnings", JSON.stringify(u)); setPastLearnings(u); setNewLearnings("saved"); } catch (e) { console.error(e); } };
  const deleteLearning = async (i) => { const u = pastLearnings.filter((_, j) => j !== i); try { await window.storage.set("sokrates-learnings", JSON.stringify(u)); setPastLearnings(u); } catch {} };
  const clearAllLearnings = async () => { try { await window.storage.delete("sokrates-learnings"); setPastLearnings([]); } catch {} };
  const resetAll = () => { setPhase("setup"); setTopic(""); setThesis(""); setMessages([]); setInput(""); setTurnCount(0); setFallaciesDetected([]); setConcessions([]); setContradictions([]); setShowFallacyRef(false); setShowToulmin(false); setDialogueEnded(false); setSynthesis(null); setNewLearnings(null); setArgMapData(null); setPerfScores(null); };

  const S = {
    label: { color: "#8a8480", fontSize: "0.7rem", letterSpacing: "0.2em", textTransform: "uppercase", display: "block", marginBottom: "0.5rem" },
    field: { width: "100%", padding: "1rem", background: "#141415", border: "1px solid #2a2928", borderRadius: "4px", color: "#e8e6e3", fontSize: "1rem", fontFamily: "'IBM Plex Mono', 'Courier New', monospace", outline: "none", marginBottom: "1.5rem", boxSizing: "border-box" },
    refBtn: { flex: 1, padding: "0.5rem", background: "transparent", border: "1px solid #2a2928", borderRadius: "4px", color: "#6b6560", fontSize: "0.7rem", fontFamily: "'IBM Plex Mono', monospace", cursor: "pointer", letterSpacing: "0.1em" },
    refPanel: { marginTop: "1rem", padding: "1rem", background: "#141415", border: "1px solid #2a2928", borderRadius: "4px", fontSize: "0.75rem", lineHeight: 1.8, color: "#8a8480" },
    badge: (bg, br, c) => ({ fontSize: "0.65rem", padding: "0.2rem 0.5rem", background: bg, border: `1px solid ${br}`, borderRadius: "2px", color: c, whiteSpace: "nowrap" }),
    goldBtn: (a) => ({ padding: "0.75rem 2rem", background: a ? "linear-gradient(135deg, #c9a84c, #b8942e)" : "#1a1a1b", border: "none", borderRadius: "4px", color: a ? "#0a0a0b" : "#4a4845", fontSize: "0.8rem", fontFamily: "inherit", fontWeight: 700, cursor: a ? "pointer" : "not-allowed", letterSpacing: "0.15em" }),
    smallBtn: (bg, br, c) => ({ padding: "0.3rem 0.75rem", background: bg, border: `1px solid ${br}`, borderRadius: "2px", color: c, fontSize: "0.65rem", fontFamily: "inherit", cursor: "pointer", letterSpacing: "0.1em" }),
  };

  if (!memoryLoaded) return <div style={{ minHeight: "100vh", background: "#0a0a0b", display: "flex", alignItems: "center", justifyContent: "center", color: "#6b6560", fontFamily: "'IBM Plex Mono', monospace" }}>Hafıza yükleniyor...</div>;

  if (phase === "setup") {
    return (
      <div style={{ minHeight: "100vh", background: "#0a0a0b", color: "#e8e6e3", fontFamily: "'IBM Plex Mono', 'Courier New', monospace", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "2rem" }}>
        <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600;700&family=Playfair+Display:wght@700;900&display=swap" rel="stylesheet" />
        <div style={{ maxWidth: 640, width: "100%" }}>
          <div style={{ marginBottom: "0.5rem", fontSize: "0.65rem", color: "#4a4845", letterSpacing: "0.3em", textTransform: "uppercase" }}>Sokratik Diyalektik</div>
          <h1 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: "2.8rem", fontWeight: 900, letterSpacing: "-0.02em", marginBottom: "0.25rem", background: "linear-gradient(135deg, #c9a84c, #f0d078, #c9a84c)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>HAKİKAT ARAYIŞI</h1>
          <p style={{ color: "#6b6560", fontSize: "0.8rem", marginBottom: "2rem", lineHeight: 1.6 }}>Kazanan yok. Kaybeden yok. Sadece hakikat var.</p>
          {pastLearnings.length > 0 && (
            <div style={{ marginBottom: "1.5rem", padding: "0.75rem 1rem", background: "#0d1a0d", border: "1px solid #1a3a1a", borderRadius: "4px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: "0.75rem", color: "#5cb85c" }}>🧠 {pastLearnings.length} öğrenilmiş bilgi hafızada</span>
              <button onClick={() => setShowMemory(!showMemory)} style={{ ...S.smallBtn("transparent", "#1a3a1a", "#5cb85c") }}>{showMemory ? "Gizle" : "Göster"}</button>
            </div>
          )}
          {showMemory && pastLearnings.length > 0 && (
            <div style={{ ...S.refPanel, marginBottom: "1.5rem", marginTop: 0 }}>
              {pastLearnings.map((l, i) => (
                <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "0.5rem", paddingBottom: "0.5rem", borderBottom: "1px solid #1e1e1f" }}>
                  <div style={{ flex: 1 }}><span style={{ color: "#d0cdc8" }}>{l.bilgi}</span>{l.kaynak && <span style={{ color: "#5a5550", marginLeft: "0.5rem" }}>[{l.kaynak}]</span>}</div>
                  <button onClick={() => deleteLearning(i)} style={{ background: "none", border: "none", color: "#6b3030", cursor: "pointer", fontSize: "0.7rem", padding: "0 0.25rem", flexShrink: 0 }}>✕</button>
                </div>
              ))}
              <button onClick={clearAllLearnings} style={{ ...S.smallBtn("#2a1515", "#4a2020", "#d9534f"), marginTop: "0.5rem" }}>Tüm hafızayı sil</button>
            </div>
          )}
          <label style={S.label}>KONU</label>
          <input value={topic} onChange={e => setTopic(e.target.value)} placeholder="Örn: Yapay zeka bilinç kazanabilir mi?" onKeyDown={e => e.key === "Enter" && topic.trim() && startDialogue()} style={S.field} />
          <label style={S.label}>BAŞLANGIÇ TEZİN (opsiyonel)</label>
          <textarea value={thesis} onChange={e => setThesis(e.target.value)} placeholder="Örn: Yapay zeka bilinç kazanamaz, çünkü bilinç biyolojik bir süreçtir." rows={3} style={{ ...S.field, resize: "vertical", lineHeight: 1.6 }} />
          <div style={{ fontSize: "0.65rem", color: "#4a4845", marginTop: "-1rem", marginBottom: "1.5rem" }}>Boş bırakırsan Sokrates sana bir başlangıç sorusu sorar.</div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "1.5rem", padding: "0.75rem 1rem", background: "#141415", border: "1px solid #2a2928", borderRadius: "4px" }}>
            <button onClick={() => setWebSearchEnabled(!webSearchEnabled)} style={{ width: 36, height: 20, borderRadius: 10, border: "none", background: webSearchEnabled ? "#5cb85c" : "#2a2928", cursor: "pointer", position: "relative", transition: "background 0.2s", padding: 0 }}>
              <div style={{ width: 16, height: 16, borderRadius: "50%", background: "#e8e6e3", position: "absolute", top: 2, left: webSearchEnabled ? 18 : 2, transition: "left 0.2s" }} />
            </button>
            <div>
              <span style={{ fontSize: "0.78rem", color: webSearchEnabled ? "#5cb85c" : "#6b6560" }}>🌐 Web Araştırma {webSearchEnabled ? "AÇIK" : "KAPALI"}</span>
              <div style={{ fontSize: "0.6rem", color: "#4a4845" }}>AI, iddialarını canlı web kaynaklarıyla doğrular</div>
            </div>
          </div>
          <button onClick={startDialogue} disabled={!topic.trim()} style={{ width: "100%", padding: "1rem", background: topic.trim() ? "linear-gradient(135deg, #c9a84c, #b8942e)" : "#1a1a1b", border: "none", borderRadius: "4px", color: topic.trim() ? "#0a0a0b" : "#4a4845", fontSize: "0.9rem", fontFamily: "inherit", fontWeight: 700, cursor: topic.trim() ? "pointer" : "not-allowed", letterSpacing: "0.15em", textTransform: "uppercase" }}>DİYALOĞU BAŞLAT</button>
          <div style={{ marginTop: "2rem", display: "flex", gap: "0.75rem" }}>
            <button onClick={() => setShowToulmin(!showToulmin)} style={S.refBtn}>{showToulmin ? "▼" : "▶"} TOULMIN MODELİ</button>
            <button onClick={() => setShowFallacyRef(!showFallacyRef)} style={S.refBtn}>{showFallacyRef ? "▼" : "▶"} SAFSATA REHBERİ</button>
          </div>
          {showToulmin && <div style={S.refPanel}><div><span style={{ color: "#c9a84c", fontWeight: 600 }}>İddia</span> — Ana argüman</div><div><span style={{ color: "#5cb85c", fontWeight: 600 }}>Kanıt</span> — Destekleyen veri</div><div><span style={{ color: "#5bc0de", fontWeight: 600 }}>Gerekçe</span> — Mantık bağı</div><div><span style={{ color: "#a0a0d0", fontWeight: 600 }}>Destek</span> — Ek kanıt</div><div><span style={{ color: "#f0ad4e", fontWeight: 600 }}>Niteleyici</span> — Sınırlar</div><div><span style={{ color: "#d9534f", fontWeight: 600 }}>Çürütme</span> — Karşı argüman</div></div>}
          {showFallacyRef && <div style={S.refPanel}>{Object.entries(FALLACIES).map(([n, d]) => <div key={n}><span style={{ color: "#d9534f", fontWeight: 600 }}>{n}</span> — {d}</div>)}</div>}
          <div style={{ marginTop: "2rem", padding: "1rem", borderLeft: "2px solid #2a2928", fontSize: "0.72rem", color: "#5a5550", lineHeight: 1.7, fontStyle: "italic" }}>"Bildiğim tek şey, hiçbir şey bilmediğimdir." — Sokrates<br/>Bu araç münazara değildir. AI haklıysa kabul eder, sen haklıysan kabul eder.</div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", background: "#0a0a0b", color: "#e8e6e3", fontFamily: "'IBM Plex Mono', 'Courier New', monospace", display: "flex", flexDirection: "column" }}>
      <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600;700&family=Playfair+Display:wght@700;900&display=swap" rel="stylesheet" />
      <div style={{ padding: "0.75rem 1.25rem", borderBottom: "1px solid #1a1a1b", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <span style={{ fontFamily: "'Playfair Display', serif", fontSize: "1rem", fontWeight: 900, color: "#c9a84c" }}>HAKİKAT ARAYIŞI</span>
          <span style={S.badge("#1a1a2e", "#2a2a4e", "#8080b0")}>tur {turnCount + 1}</span>
          {pastLearnings.length > 0 && <span style={S.badge("#0d1a0d", "#1a3a1a", "#5cb85c")}>🧠 {pastLearnings.length}</span>}
          {webSearchEnabled && <span style={S.badge("#0d1a1a", "#1a3a3a", "#5bc0de")}>🌐</span>}
        </div>
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
          {concessions.length > 0 && <span style={S.badge("#0d1a0d", "#1a3a1a", "#5cb85c")}>✓ {concessions.length} kabul</span>}
          {fallaciesDetected.length > 0 && <span style={S.badge("#2a1515", "#4a2020", "#d9534f")}>⚠ {fallaciesDetected.length} safsata</span>}
          {contradictions.length > 0 && <span style={S.badge("#2a2a15", "#4a4a20", "#f0ad4e")}>⚡ {contradictions.length} çelişki</span>}
          {!dialogueEnded && <button onClick={endDialogue} style={S.smallBtn("#1a1510", "#3a3020", "#c9a84c")}>SONLANDIR</button>}
          <button onClick={resetAll} style={S.smallBtn("#141415", "#2a2928", "#6b6560")}>YENİ DİYALOG</button>
        </div>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: "1rem 1.25rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
        {messages.map((msg, i) => {
          if (msg.type === "info") return <div key={i} style={{ textAlign: "center", fontSize: "0.75rem", color: "#6b6560", padding: "0.5rem", whiteSpace: "pre-line" }}>{msg.content}</div>;
          const isU = msg.role === "user";
          return (
            <div key={i} style={{ display: "flex", justifyContent: isU ? "flex-end" : "flex-start" }}>
              <div style={{ maxWidth: "85%", padding: "1rem 1.25rem", background: isU ? "#0d1a0d" : "#141415", border: `1px solid ${isU ? "#1a3a1a" : "#2a2928"}`, borderRadius: isU ? "12px 12px 2px 12px" : "12px 12px 12px 2px", fontSize: "0.82rem", lineHeight: 1.75, color: "#d0cdc8", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                <div style={{ fontSize: "0.6rem", color: isU ? "#5cb85c" : "#c9a84c", letterSpacing: "0.15em", textTransform: "uppercase", marginBottom: "0.5rem", fontWeight: 600 }}>{isU ? "SEN" : "SOKRATES"}{!isU && webSearchEnabled ? " 🌐" : ""}</div>
                {msg.content}
              </div>
            </div>
          );
        })}
        {loading && <div style={{ display: "flex", justifyContent: "flex-start" }}><div style={{ padding: "1rem 1.25rem", background: "#141415", border: "1px solid #2a2928", borderRadius: "12px 12px 12px 2px", fontSize: "0.82rem", color: "#6b6560" }}><span style={{ animation: "pulse 1.5s infinite" }}>{webSearchEnabled ? "Araştırıyor ve düşünüyor..." : "Düşünüyor..."}</span></div></div>}
        {synthesis && <div style={{ padding: "1.5rem", background: "#1a1510", border: "1px solid #3a3020", borderRadius: "8px", fontSize: "0.82rem", lineHeight: 1.75, color: "#d0cdc8", whiteSpace: "pre-wrap" }}><div style={{ fontSize: "0.7rem", color: "#c9a84c", letterSpacing: "0.2em", textTransform: "uppercase", marginBottom: "0.75rem", fontWeight: 700 }}>HAKİKAT SENTEZİ</div>{synthesis}</div>}
        {perfScores && <ScoreRadar scores={perfScores} />}
        {synthesis && !argMapData && !argMapLoading && <div style={{ textAlign: "center", padding: "0.5rem" }}><button onClick={requestArgMap} style={S.goldBtn(true)}>🗺️ ARGÜMAN HARİTASI</button></div>}
        {argMapLoading && <div style={{ textAlign: "center", padding: "0.75rem", color: "#c9a84c", fontSize: "0.8rem" }}>Argüman haritası oluşturuluyor...</div>}
        {argMapData && <ArgumentMap argData={argMapData} />}
        {synthesis && newLearnings === null && !extractingLearnings && <div style={{ textAlign: "center", padding: "1rem" }}><button onClick={extractLearnings} style={S.goldBtn(true)}>🧠 ÖĞRENMELERİ ÇIKART</button></div>}
        {extractingLearnings && <div style={{ textAlign: "center", padding: "1rem", color: "#c9a84c", fontSize: "0.8rem" }}>Öğrenmeler çıkartılıyor...</div>}
        {Array.isArray(newLearnings) && newLearnings.length > 0 && (
          <div style={{ padding: "1.5rem", background: "#0d1a0d", border: "1px solid #1a3a1a", borderRadius: "8px" }}>
            <div style={{ fontSize: "0.7rem", color: "#5cb85c", letterSpacing: "0.2em", textTransform: "uppercase", marginBottom: "0.75rem", fontWeight: 700 }}>YENİ ÖĞRENMELER — Onay Bekliyor</div>
            {newLearnings.map((l, i) => <div key={i} style={{ fontSize: "0.8rem", color: "#d0cdc8", marginBottom: "0.5rem", paddingLeft: "0.75rem", borderLeft: "2px solid #2d6b2d" }}>{l.bilgi}{l.kaynak && <span style={{ color: "#5a5550" }}> [{l.kaynak}]</span>}</div>)}
            <div style={{ display: "flex", gap: "0.75rem", marginTop: "1rem" }}>
              <button onClick={saveLearnings} style={S.goldBtn(true)}>✓ HAFIZAYA KAYDET</button>
              <button onClick={() => setNewLearnings("skipped")} style={S.smallBtn("#2a1515", "#4a2020", "#d9534f")}>Kaydetme</button>
            </div>
          </div>
        )}
        {Array.isArray(newLearnings) && newLearnings.length === 0 && <div style={{ textAlign: "center", padding: "0.75rem", color: "#6b6560", fontSize: "0.8rem" }}>Bu diyalogdan kaydedilecek yeni öğrenme bulunamadı.</div>}
        {newLearnings === "saved" && <div style={{ textAlign: "center", padding: "0.75rem", color: "#5cb85c", fontSize: "0.8rem" }}>✓ Öğrenmeler hafızaya kaydedildi.</div>}
        {newLearnings === "skipped" && <div style={{ textAlign: "center", padding: "0.75rem", color: "#6b6560", fontSize: "0.8rem" }}>Öğrenmeler kaydedilmedi.</div>}
        {(newLearnings === "saved" || newLearnings === "skipped" || (Array.isArray(newLearnings) && newLearnings.length === 0)) && (
          <div style={{ margin: "1rem 0", padding: "1.25rem", background: "linear-gradient(135deg, #0d0d1a 0%, #1a1020 100%)", border: "1px solid #2a2540", borderRadius: "8px" }}>
            <div style={{ fontSize: "0.7rem", color: "#9080c0", letterSpacing: "0.2em", textTransform: "uppercase", marginBottom: "0.75rem", fontWeight: 700 }}>CLAUDE AI'I GELİŞTİRMEYE KATKI</div>
            <p style={{ fontSize: "0.78rem", color: "#b0a8c8", lineHeight: 1.7, margin: "0 0 1rem 0" }}>Bu diyalogda AI yanlış bilgi verdiyse, Anthropic'e geri bildirim göndererek Claude'un gelecek versiyonlarını iyileştir.</p>
            <div style={{ fontSize: "0.72rem", color: "#8a80a0", lineHeight: 1.8, marginBottom: "1rem", paddingLeft: "0.75rem", borderLeft: "2px solid #3a3060" }}>
              <div style={{ marginBottom: "0.3rem" }}><span style={{ color: "#5cb85c" }}>👍</span> Doğru ve faydalı → <strong style={{ color: "#c0b8d8" }}>thumbs up</strong></div>
              <div style={{ marginBottom: "0.3rem" }}><span style={{ color: "#d9534f" }}>👎</span> Yanlış bilgi → <strong style={{ color: "#c0b8d8" }}>thumbs down + açıklama</strong></div>
              <div><span style={{ color: "#f0ad4e" }}>💡</span> Önemli düzeltme → <strong style={{ color: "#c0b8d8" }}>thumbs down + detay</strong></div>
            </div>
            <p style={{ fontSize: "0.68rem", color: "#6b6080", lineHeight: 1.6, margin: 0, fontStyle: "italic" }}>Anthropic, geri bildirimleri RLHF eğitimine dahil eder. Senin katkın milyonlarca kullanıcı için fark yaratabilir.</p>
          </div>
        )}
        {dialogueEnded && !synthesis && !synthesizing && <div style={{ textAlign: "center", padding: "1rem" }}><button onClick={requestSynthesis} style={S.goldBtn(true)}>HAKİKAT SENTEZİ</button></div>}
        {synthesizing && <div style={{ textAlign: "center", padding: "1rem", color: "#c9a84c", fontSize: "0.8rem" }}>Hakikat sentezi hazırlanıyor...</div>}
        <div ref={chatEndRef} />
      </div>
      {!dialogueEnded && (
        <div style={{ padding: "1rem 1.25rem", borderTop: "1px solid #1a1a1b", background: "#0d0d0e" }}>
          <div style={{ display: "flex", gap: "0.75rem", maxWidth: 900, margin: "0 auto" }}>
            <textarea value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); } }} placeholder="Düşünceni yaz... (Shift+Enter = yeni satır)" rows={2} style={{ flex: 1, padding: "0.75rem 1rem", background: "#141415", border: "1px solid #2a2928", borderRadius: "4px", color: "#e8e6e3", fontSize: "0.85rem", fontFamily: "inherit", outline: "none", resize: "vertical", lineHeight: 1.6 }} />
            <button onClick={sendMessage} disabled={!input.trim() || loading} style={{ padding: "0.75rem 1.5rem", background: input.trim() && !loading ? "linear-gradient(135deg, #c9a84c, #b8942e)" : "#1a1a1b", border: "none", borderRadius: "4px", color: input.trim() && !loading ? "#0a0a0b" : "#4a4845", fontSize: "0.75rem", fontFamily: "inherit", fontWeight: 700, cursor: input.trim() && !loading ? "pointer" : "not-allowed", letterSpacing: "0.1em", alignSelf: "flex-end", minWidth: 80 }}>GÖNDER</button>
          </div>
          <div style={{ display: "flex", gap: "1.5rem", justifyContent: "center", marginTop: "0.5rem", fontSize: "0.6rem", color: "#4a4845" }}>
            <span>İddia → Kanıt → Gerekçe</span><span>·</span><span>Kaynak: [Yazar, Yıl]</span><span>·</span><span>Haklıysa kabul et</span><span>·</span><span>Yanlışsa düzelt</span>{webSearchEnabled && <><span>·</span><span>🌐 Web doğrulama aktif</span></>}
          </div>
        </div>
      )}
      <style>{`
        @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }
        * { box-sizing: border-box; }
        textarea::placeholder, input::placeholder { color: #4a4845; }
        ::-webkit-scrollbar { width: 6px; }
        ::-webkit-scrollbar-track { background: #0a0a0b; }
        ::-webkit-scrollbar-thumb { background: #2a2928; border-radius: 3px; }
      `}</style>
    </div>
  );
}
