"""
OmicLens — FastAPI Backend v4
Fixes:
  [2] Domain-configurable AI prompts
  [3] Auth (X-OmicLens-Token header) + rate limiting
  [4] Server-managed Anthropic key
  [5] MOFA/DIABLO disclaimer via /api/info
  [6] Robust XML parsing delegated to bio_pipeline
"""
import os, json, time, hashlib, httpx
from pathlib import Path
from collections import defaultdict
from typing import Optional
from dotenv import load_dotenv
from pydantic import BaseModel
from fastapi import FastAPI, Request, HTTPException, Depends
from fastapi.responses import StreamingResponse, JSONResponse, FileResponse
from fastapi.middleware.cors import CORSMiddleware
from bio_pipeline import run_pipeline, build_claude_context, build_pubmed_refs
from mofa_diablo import run_mofa, run_diablo

load_dotenv()

ANTHROPIC_API_KEY     = os.getenv("ANTHROPIC_API_KEY", "")
ANTHROPIC_URL         = "https://api.anthropic.com/v1/messages"
MODEL                 = "claude-sonnet-4-20250514"
MAX_TOKENS            = 4000
OMICLENS_ACCESS_TOKEN = os.getenv("OMICLENS_ACCESS_TOKEN", "")
RATE_LIMIT_RPM        = int(os.getenv("RATE_LIMIT_RPM", "10"))

DOMAINS = {
    "neurodegeneration": {
        "label": "Neurodegeneration",
        "researcher_role": "senior neuroscience researcher specialising in neurodegeneration",
        "field_context": "neurodegenerative disease (Alzheimer, Parkinson, ALS, Huntington)",
        "pubmed_keywords": "neurodegeneration OR Alzheimer OR Parkinson OR ALS",
    },
    "oncology": {
        "label": "Oncology",
        "researcher_role": "senior cancer biologist",
        "field_context": "cancer biology and tumour genomics",
        "pubmed_keywords": "cancer OR tumour OR oncology OR carcinoma",
    },
    "immunology": {
        "label": "Immunology",
        "researcher_role": "senior immunologist",
        "field_context": "immune system biology and inflammatory disease",
        "pubmed_keywords": "immunology OR inflammation OR autoimmune OR T-cell",
    },
    "cardiology": {
        "label": "Cardiovascular",
        "researcher_role": "senior cardiovascular researcher",
        "field_context": "cardiovascular disease and cardiac biology",
        "pubmed_keywords": "cardiovascular OR heart failure OR atherosclerosis",
    },
    "microbiome": {
        "label": "Microbiome",
        "researcher_role": "senior microbiome researcher",
        "field_context": "host-microbiome interactions and microbial ecology",
        "pubmed_keywords": "microbiome OR gut microbiota OR dysbiosis OR metagenomics",
    },
    "metabolism": {
        "label": "Metabolism / Diabetes",
        "researcher_role": "senior metabolic disease researcher",
        "field_context": "metabolic disease, diabetes, and obesity",
        "pubmed_keywords": "diabetes OR obesity OR metabolic syndrome OR insulin resistance",
    },
    "generic": {
        "label": "General / Custom",
        "researcher_role": "senior bioinformatician",
        "field_context": "human disease biology",
        "pubmed_keywords": "multi-omics OR systems biology OR integrative genomics",
    },
}
DEFAULT_DOMAIN = "neurodegeneration"

_rate_store: dict = defaultdict(list)

def _check_rate_limit(ip: str):
    if RATE_LIMIT_RPM <= 0: return
    now = time.time()
    _rate_store[ip] = [t for t in _rate_store[ip] if now - t < 60]
    if len(_rate_store[ip]) >= RATE_LIMIT_RPM:
        raise HTTPException(429, detail={"error": "rate_limit",
            "message": f"Too many AI requests. Limit: {RATE_LIMIT_RPM}/min."})
    _rate_store[ip].append(now)

def _require_auth(request: Request):
    if not OMICLENS_ACCESS_TOKEN: return
    token    = request.headers.get("X-OmicLens-Token", "")
    expected = hashlib.sha256(OMICLENS_ACCESS_TOKEN.encode()).digest()
    provided = hashlib.sha256(token.encode()).digest()
    if expected != provided:
        raise HTTPException(401, detail={"error": "unauthorized",
            "message": "Missing or invalid X-OmicLens-Token header."})

app = FastAPI(title="OmicLens API", version="4.0.0")
_allowed_origins = os.getenv("ALLOWED_ORIGINS", "*").split(",")
app.add_middleware(CORSMiddleware, allow_origins=_allowed_origins,
    allow_methods=["*"], allow_headers=["*"])


STATIC_DIR = Path(__file__).parent / "static"
NO_CACHE = {"Cache-Control": "no-cache, no-store, must-revalidate",
            "Pragma": "no-cache", "Expires": "0"}

@app.get("/")
async def serve_index():
    return FileResponse(STATIC_DIR / "index.html", headers=NO_CACHE)

@app.get("/css/{filename:path}")
async def serve_css(filename: str):
    f = STATIC_DIR / "css" / filename
    if not f.exists(): raise HTTPException(404)
    return FileResponse(f)

@app.get("/js/{filename:path}")
async def serve_js(filename: str):
    f = STATIC_DIR / "js" / filename
    if not f.exists(): raise HTTPException(404)
    return FileResponse(f)


@app.get("/api/health")
async def health():
    key_ok = bool(ANTHROPIC_API_KEY and ANTHROPIC_API_KEY.startswith("sk-"))
    return {"status": "ok", "api_key_configured": key_ok, "model": MODEL,
            "version": "5.0.0", "auth_enabled": bool(OMICLENS_ACCESS_TOKEN),
            "rate_limit_rpm": RATE_LIMIT_RPM}

@app.get("/api/ai/status")
async def ai_status():
    return {"ai_enabled": bool(ANTHROPIC_API_KEY and ANTHROPIC_API_KEY.startswith("sk-"))}

@app.get("/api/domains")
async def list_domains():
    return {"domains": [{"id": k, "label": v["label"]} for k, v in DOMAINS.items()],
            "default": DEFAULT_DOMAIN}

@app.get("/api/info")
async def platform_info():
    return {
        "version": "5.0.0",
        "mofa_disclaimer": (
            "MOFA+ and DIABLO are pure NumPy/SciPy approximations of the original "
            "algorithms (Argelaguet et al. 2018; Singh et al. 2019). "
            "Results may differ from mofapy2 / mixOmics."
        ),
        "data_sources": ["Enrichr", "MyGene.info", "PubMed (NCBI)", "OpenTargets"],
        "ai_model": MODEL,
    }

def _api_headers():
    return {"x-api-key": ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01",
            "content-type": "application/json"}

def _check_key():
    if not ANTHROPIC_API_KEY or not ANTHROPIC_API_KEY.startswith("sk-"):
        raise HTTPException(503, detail={"error": "no_api_key",
            "message": "AI features require an Anthropic API key in .env"})

def sse(event, data):
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"

def _get_domain(domain_id):
    return DOMAINS.get(domain_id or DEFAULT_DOMAIN, DOMAINS[DEFAULT_DOMAIN])

async def stream_claude(messages, max_tokens=MAX_TOKENS):
    body = {"model": MODEL, "max_tokens": max_tokens, "stream": True, "messages": messages}
    async with httpx.AsyncClient(timeout=180) as c:
        async with c.stream("POST", ANTHROPIC_URL, headers=_api_headers(), json=body) as r:
            if r.status_code != 200:
                err = await r.aread()
                yield sse("error", {"error": err.decode()}); return
            async for line in r.aiter_lines():
                if not line or not line.startswith("data:"): continue
                raw = line[5:].strip()
                if raw == "[DONE]": return
                try:
                    evt = json.loads(raw)
                    if (evt.get("type") == "content_block_delta"
                            and evt.get("delta", {}).get("type") == "text_delta"):
                        yield sse("delta", {"text": evt["delta"]["text"]})
                except Exception: pass

@app.get("/api/refseq")
async def refseq_genes(chrom: str, start: int, end: int):
    UCSC_TRACKS = ["ncbiRefSeqCurated", "ncbiRefSeq", "refGene"]
    UCSC_BASE   = "https://api.genome.ucsc.edu/getData/track"
    async with httpx.AsyncClient(timeout=15) as client:
        for track in UCSC_TRACKS:
            try:
                url = (f"{UCSC_BASE}?genome=hg38&track={track}"
                       f"&chrom={chrom}&start={start}&end={end}&maxItemsOutput=100")
                resp = await client.get(url)
                if resp.status_code != 200: continue
                data = resp.json()
                raw  = data.get(track) or data.get("data") or []
                if not raw: continue
                genes = []
                for g in raw:
                    ex_s = [int(x) for x in g.get("exonStarts","").split(",") if x]
                    ex_e = [int(x) for x in g.get("exonEnds","").split(",") if x]
                    genes.append({"name": g.get("name",""), "name2": g.get("name2",""),
                        "txStart": g.get("txStart",0), "txEnd": g.get("txEnd",0),
                        "cdsStart": g.get("cdsStart",g.get("txStart",0)),
                        "cdsEnd":   g.get("cdsEnd",g.get("txEnd",0)),
                        "strand": g.get("strand","+"),
                        "biotype": "lncRNA" if g.get("name","").startswith("NR_") else "protein_coding",
                        "exons": [{"start":s,"end":e} for s,e in zip(ex_s,ex_e) if e>s]})
                return JSONResponse({"genes": genes, "track": track, "count": len(genes)})
            except Exception: continue
    raise HTTPException(502, "UCSC API unavailable")

class ReportRequest(BaseModel):
    features: dict
    domain:   Optional[str] = None

@app.post("/api/ai/report")
async def ai_report(req: ReportRequest, request: Request, _auth=Depends(_require_auth)):
    _check_key()
    _check_rate_limit(request.client.host)
    domain = _get_domain(req.domain)

    async def generate():
        yield sse("progress", {"step":1,"msg":"Querying Enrichr for pathway enrichment…","detail":"KEGG · Reactome · GO · DisGeNET"})
        yield sse("progress", {"step":2,"msg":"Fetching gene annotations, literature & disease data…","detail":"MyGene.info · PubMed · OpenTargets"})
        try:
            db = await run_pipeline(req.features, pubmed_keywords=domain["pubmed_keywords"])
        except Exception as e:
            yield sse("error", {"error": f"Pipeline error: {str(e)}"}); return

        pubmed_refs  = build_pubmed_refs(db.get("pubmed", []))
        enrichr      = db.get("enrichr", {})
        top_pathways = []
        for lib in ["KEGG_2021_Human","Reactome_2022","GO_Biological_Process_2023"]:
            for h in (enrichr.get(lib) or [])[:3]:
                top_pathways.append({"source":lib.split("_")[0],"term":h["term"],"adjp":h["adjp"],"genes":h["genes"][:8]})
        yield sse("db_results", {"pathways":top_pathways[:12],"refs":pubmed_refs,
            "gene_count":len(db.get("genes",[])),"ot_genes":list(db.get("opentargets",{}).keys())})
        yield sse("progress", {"step":3,"msg":"Claude is writing the scientific narrative…","detail":"Synthesizing all database evidence"})

        context  = build_claude_context(req.features, db)
        cite_map = " ".join(f"[{r['num']}]={r['url']}" for r in pubmed_refs)
        role, field = domain["researcher_role"], domain["field_context"]
        prompt = (
            f"You are a {role}. Synthesize the evidence below into a scientific report focused on {field}.\n"
            "All facts come from real databases — do NOT invent citations or data.\n\n"
            f"{context}\n\n"
            "Write in English using EXACTLY this HTML (no other tags):\n\n"
            '<div class="ai-section-head">Background</div>\n'
            f"<p>2 sentences: {field} context and rationale for multi-omics.</p>\n\n"
            '<div class="ai-section-head">Pathway Analysis</div>\n'
            "<p>Top enriched pathways: name each, key genes, mechanism, disease relevance. "
            f"Cite PubMed as <a class='ai-cite' href='URL' target='_blank'>[N]</a>. URLs: {cite_map or 'none'}</p>\n\n"
            '<div class="ai-section-head">Gene-Disease Associations</div>\n'
            "<p>Most relevant genes from OpenTargets/MyGene: disease associations and drug targets.</p>\n\n"
            '<div class="ai-section-head">Integrated Hypotheses</div>\n'
            "<p>2-3 testable hypotheses from multi-omics convergence.</p>\n\n"
            '<div class="ai-section-head">Conclusions</div>\n'
            "<p>2 sentences: translational relevance for biomarkers or drug targets.</p>\n\n"
            "Rules: prose only, no bullets, ground all claims in data above, 500-700 words."
        )
        yield sse("stream_start", {"refs": pubmed_refs, "pathways": top_pathways[:6]})
        async for chunk in stream_claude([{"role":"user","content":prompt}]):
            yield chunk
        yield sse("done", {"msg": "Analysis complete"})

    return StreamingResponse(generate(), media_type="text/event-stream",
                             headers={"Cache-Control":"no-cache","X-Accel-Buffering":"no"})

class PlotRequest(BaseModel):
    plot:    str
    context: str
    domain:  Optional[str] = None

@app.post("/api/ai/plot")
async def ai_plot(req: PlotRequest, request: Request, _auth=Depends(_require_auth)):
    _check_key()
    _check_rate_limit(request.client.host)
    domain = _get_domain(req.domain)
    role, field = domain["researcher_role"], domain["field_context"]
    prompt = (
        f"You are a {role}. Interpret this plot (~150 words) in the context of {field}.\n\n"
        f"Plot: {req.plot}\nData: {req.context}\n\n"
        "Use EXACTLY this HTML structure:\n"
        '<div class="ai-section-head">Key Findings</div>\n'
        "<p>2 sentences: what this plot shows and most notable features.</p>\n"
        f'<div class="ai-section-head">{field.split()[0].title()} Relevance</div>\n'
        "<p>2 sentences connecting findings to disease mechanisms.</p>\n"
        '<div class="ai-section-head">Suggested Next Step</div>\n'
        "<p>1 sentence: most informative follow-up analysis.</p>\n\n"
        "Rules: scientific English prose, name specific genes/values."
    )
    async def generate():
        async for chunk in stream_claude([{"role":"user","content":prompt}], 700):
            yield chunk
        yield sse("done", {})
    return StreamingResponse(generate(), media_type="text/event-stream",
                             headers={"Cache-Control":"no-cache","X-Accel-Buffering":"no"})

class PlotChatMessage(BaseModel):
    role:    str
    content: str

class PlotChatRequest(BaseModel):
    plot:    str
    context: str
    history: list[PlotChatMessage] = []
    message: str
    domain:  Optional[str] = None

@app.post("/api/ai/plot-chat")
async def ai_plot_chat(req: PlotChatRequest, request: Request, _auth=Depends(_require_auth)):
    _check_key()
    _check_rate_limit(request.client.host)
    domain = _get_domain(req.domain)
    role, field = domain["researcher_role"], domain["field_context"]
    system_ctx = (
        f"You are a {role} helping a researcher analyse a {req.plot} plot "
        f"in the context of {field}.\n"
        f"Plot data summary: {req.context}\n\n"
        "Answer questions about this specific plot concisely (100-200 words). "
        "Reference specific genes, values, or clusters when relevant. "
        "Use scientific but accessible language."
    )
    messages = [
        {"role": "user",      "content": system_ctx},
        {"role": "assistant", "content": f"Understood. I'm ready to answer questions about this {req.plot} plot."},
    ]
    for msg in req.history[-12:]:
        messages.append({"role": msg.role, "content": msg.content})
    messages.append({"role": "user", "content": req.message})

    async def generate():
        async for chunk in stream_claude(messages, max_tokens=600):
            yield chunk
        yield sse("done", {})
    return StreamingResponse(generate(), media_type="text/event-stream",
                             headers={"Cache-Control":"no-cache","X-Accel-Buffering":"no"})

@app.post("/api/ai/chat")
async def ai_chat(request: Request, _auth=Depends(_require_auth)):
    _check_key()
    _check_rate_limit(request.client.host)
    try: body = await request.json()
    except Exception: raise HTTPException(400, "Invalid JSON")
    body["model"]      = MODEL
    body["max_tokens"] = min(body.get("max_tokens",1000), MAX_TOKENS)
    if body.get("stream"):
        async def gen():
            async with httpx.AsyncClient(timeout=120) as c:
                async with c.stream("POST", ANTHROPIC_URL, headers=_api_headers(), json=body) as r:
                    if r.status_code != 200:
                        err = await r.aread()
                        yield f"data: {json.dumps({'error':err.decode()})}\n\n"; return
                    async for line in r.aiter_lines():
                        yield (f"{line}\n" if line else "\n")
        return StreamingResponse(gen(), media_type="text/event-stream",
                                 headers={"Cache-Control":"no-cache"})
    async with httpx.AsyncClient(timeout=120) as c:
        r = await c.post(ANTHROPIC_URL, headers=_api_headers(), json=body)
        if r.status_code != 200: raise HTTPException(r.status_code, r.text)
        return JSONResponse(content=r.json())



# ── GET /api/alphafold/{uniprot_id} ───────────────────────────────
# Server-side proxy for AlphaFold PDB files.
# Step 1: query the AlphaFold API to get the correct pdbUrl(s)
#         (handles multi-fragment proteins like LRRK2 which has F1/F2/F3)
# Step 2: fetch and return the PDB file for fragment F1.
# alphafold.ebi.ac.uk/files/ has no CORS headers — must proxy server-side.
import re as _re
@app.get("/api/alphafold/{uniprot_id}")
async def alphafold_proxy(uniprot_id: str):
    uid = uniprot_id.strip().upper()
    if not _re.match(r"^[A-Z][0-9][A-Z0-9]{3}[0-9]([A-Z0-9]{2})?$", uid):
        raise HTTPException(400, "Invalid UniProt accession format")

    from fastapi.responses import Response as FastResponse

    async with httpx.AsyncClient(timeout=30, follow_redirects=True) as client:
        # Step 1: get metadata from AlphaFold API (this endpoint HAS CORS,
        # but we proxy here to keep all logic server-side and handle fragments)
        api_url = f"https://alphafold.ebi.ac.uk/api/prediction/{uid}"
        try:
            api_r = await client.get(api_url)
        except Exception as e:
            raise HTTPException(502, f"AlphaFold API unreachable: {e}")

        if api_r.status_code == 404:
            raise HTTPException(404, f"No AlphaFold model for {uid}")
        if api_r.status_code != 200:
            raise HTTPException(502, f"AlphaFold API returned {api_r.status_code}")

        try:
            entries = api_r.json()
            if not isinstance(entries, list):
                entries = [entries]
        except Exception:
            raise HTTPException(502, "Invalid JSON from AlphaFold API")

        if not entries:
            raise HTTPException(404, f"No AlphaFold entries for {uid}")

        # Pick fragment 1 (pdbUrl from the entry with fragmentNumber=1, or first entry)
        entry = next((e for e in entries if e.get("fragmentNumber") == 1), entries[0])
        pdb_url = entry.get("pdbUrl")
        if not pdb_url:
            raise HTTPException(502, "AlphaFold API response missing pdbUrl")

        # Step 2: fetch the actual PDB file
        try:
            pdb_r = await client.get(pdb_url)
        except Exception as e:
            raise HTTPException(502, f"Failed to fetch PDB file: {e}")

        if pdb_r.status_code != 200:
            raise HTTPException(502, f"PDB file returned {pdb_r.status_code}")

        fragment = entry.get("fragmentNumber", 1)
        return FastResponse(
            content=pdb_r.content,
            media_type="chemical/x-pdb",
            headers={
                "Content-Disposition": f'inline; filename="AF-{uid}-F{fragment}-model_v4.pdb"',
                "Cache-Control": "public, max-age=86400",
                "X-Fragment": str(fragment),
                "X-Total-Fragments": str(len(entries)),
            }
        )


class MofaRequest(BaseModel):
    layers: dict; feature_names: dict; sample_names: list; n_factors: int = 5

@app.post("/api/mofa")
async def mofa_endpoint(req: MofaRequest):
    if len(req.layers) < 2: raise HTTPException(400,"MOFA+ requires ≥2 layers.")
    if len(req.sample_names) < 4: raise HTTPException(400,"MOFA+ requires ≥4 samples.")
    try:
        return JSONResponse(content=run_mofa(layers=req.layers,feature_names=req.feature_names,
                                             sample_names=req.sample_names,n_factors=min(req.n_factors,10)))
    except Exception as e: raise HTTPException(500, f"MOFA+ failed: {str(e)}")

class DiabloRequest(BaseModel):
    layers: dict; feature_names: dict; sample_names: list; groups: list
    n_components: int = 3; keepX: dict = {}

@app.post("/api/diablo")
async def diablo_endpoint(req: DiabloRequest):
    if len(req.layers) < 2: raise HTTPException(400,"DIABLO requires ≥2 layers.")
    if len(set(req.groups)) < 2: raise HTTPException(400,"DIABLO requires ≥2 groups.")
    if len(req.sample_names) < 4: raise HTTPException(400,"DIABLO requires ≥4 samples.")
    try:
        return JSONResponse(content=run_diablo(layers=req.layers,feature_names=req.feature_names,
                                               sample_names=req.sample_names,groups=req.groups,
                                               n_components=min(req.n_components,5),keepX=req.keepX or None))
    except Exception as e: raise HTTPException(500, f"DIABLO failed: {str(e)}")
