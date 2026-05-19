"""
OmicLens — Biological Data Pipeline
Fetches real data from 4 databases before Claude synthesizes the narrative.

Databases:
  1. Enrichr         — pathway enrichment (KEGG, GO, Reactome)
  2. MyGene.info     — gene annotations, function, disease
  3. PubMed (NCBI)   — recent abstracts for top pathways
  4. OpenTargets     — disease associations, drug targets, evidence scores
"""

import asyncio
import httpx
import urllib.parse
from typing import Optional

# ── Timeouts ──────────────────────────────────────────────────
TIMEOUT = httpx.Timeout(30.0, connect=10.0)

# ══════════════════════════════════════════════════════════════
# 1. ENRICHR
# ══════════════════════════════════════════════════════════════
ENRICHR_BASE = "https://maayanlab.cloud/Enrichr"
ENRICHR_LIBS = [
    "KEGG_2021_Human",
    "Reactome_2022",
    "GO_Biological_Process_2023",
    "DisGeNET",
]

async def enrichr_query(genes: list[str]) -> dict:
    """
    Submit gene list to Enrichr, fetch enrichment results
    from multiple libraries. Returns top hits per library.
    """
    if not genes:
        return {}

    gene_str = "\n".join(genes[:200])  # Enrichr cap
    results = {}

    async with httpx.AsyncClient(timeout=TIMEOUT) as client:
        # Step 1: add gene list
        try:
            r = await client.post(
                f"{ENRICHR_BASE}/addList",
                data={"list": gene_str, "description": "OmicLens"},
            )
            r.raise_for_status()
            user_list_id = r.json().get("userListId")
            if not user_list_id:
                return {}
        except Exception as e:
            return {"error": str(e)}

        # Step 2: fetch results from each library (concurrently)
        async def fetch_lib(lib):
            try:
                r2 = await client.get(
                    f"{ENRICHR_BASE}/enrich",
                    params={"userListId": user_list_id, "backgroundType": lib},
                )
                r2.raise_for_status()
                data = r2.json().get(lib, [])
                # Each entry: [rank, term, p-val, z-score, combined, genes, adj-p, ...]
                top = []
                for entry in data[:8]:
                    try:
                        top.append({
                            "term":    entry[1],
                            "pval":    round(entry[2], 6),
                            "adjp":    round(entry[6], 6),
                            "zscore":  round(entry[3], 3),
                            "genes":   entry[5][:12],   # list of overlapping genes
                            "overlap": len(entry[5]),
                        })
                    except (IndexError, TypeError):
                        pass
                return lib, top
            except Exception as e:
                return lib, []

        tasks = [fetch_lib(lib) for lib in ENRICHR_LIBS]
        for lib, hits in await asyncio.gather(*tasks):
            results[lib] = hits

    return results


# ══════════════════════════════════════════════════════════════
# 2. MYGENE.INFO
# ══════════════════════════════════════════════════════════════
MYGENE_URL = "https://mygene.info/v3/querymany"

async def mygene_annotate(genes: list[str]) -> dict:
    """
    Batch-annotate up to 50 genes: summary, pathway, MIM disease,
    chromosome, uniprot, GO terms.
    """
    if not genes:
        return {}

    query_genes = genes[:50]
    fields = "symbol,name,summary,pathway,MIM,uniprot,genomic_pos,go,type_of_gene"

    async with httpx.AsyncClient(timeout=TIMEOUT) as client:
        try:
            r = await client.post(MYGENE_URL, data={
                "q":       ",".join(query_genes),
                "scopes":  "symbol,alias",
                "fields":  fields,
                "species": "human",
                "size":    50,
            })
            r.raise_for_status()
            hits = r.json()
        except Exception as e:
            return {"error": str(e)}

    annotated = {}
    for hit in hits:
        if hit.get("notfound"):
            continue
        sym = hit.get("symbol") or hit.get("query", "")
        ann = {
            "symbol":   sym,
            "name":     hit.get("name", ""),
            "summary":  (hit.get("summary") or "")[:300],
            "type":     hit.get("type_of_gene", ""),
        }
        # Pathways
        pw = hit.get("pathway", {})
        kegg_paths = []
        if isinstance(pw.get("kegg"), list):
            kegg_paths = [p.get("name","") for p in pw["kegg"][:4]]
        elif isinstance(pw.get("kegg"), dict):
            kegg_paths = [pw["kegg"].get("name","")]
        ann["kegg_pathways"] = kegg_paths

        # Disease (MIM)
        mim = hit.get("MIM", [])
        if isinstance(mim, dict):
            mim = [mim]
        ann["diseases"] = [m.get("description","") for m in mim[:3] if isinstance(m, dict)]

        # UniProt
        up = hit.get("uniprot", {})
        if isinstance(up, dict):
            ann["uniprot"] = up.get("Swiss-Prot") or up.get("TrEMBL", "")
        else:
            ann["uniprot"] = ""

        annotated[sym] = ann

    return annotated


# ══════════════════════════════════════════════════════════════
# 3. PUBMED (NCBI E-utilities)
# ══════════════════════════════════════════════════════════════
NCBI_BASE = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils"

async def pubmed_search(query: str, max_results: int = 5,
                        min_year: int = 2020) -> list[dict]:
    """
    Search PubMed using xml.etree for robust parsing (Fix 6).
    Returns list of {pmid, title, authors, journal, year, abstract}.
    """
    import xml.etree.ElementTree as ET
    full_query = f"({query}) AND ({min_year}:3000[pdat])"

    async with httpx.AsyncClient(timeout=TIMEOUT) as client:
        try:
            r = await client.get(f"{NCBI_BASE}/esearch.fcgi", params={
                "db": "pubmed", "term": full_query,
                "retmax": max_results, "sort": "relevance", "retmode": "json",
            })
            r.raise_for_status()
            ids = r.json().get("esearchresult", {}).get("idlist", [])
        except Exception:
            return []
        if not ids:
            return []
        try:
            r2 = await client.get(f"{NCBI_BASE}/efetch.fcgi", params={
                "db": "pubmed", "id": ",".join(ids),
                "retmode": "xml", "rettype": "abstract",
            })
            r2.raise_for_status()
            xml_text = r2.text
        except Exception:
            return []

    articles = []
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        return []

    def _text(elem, path, default=""):
        node = elem.find(path)
        if node is None: return default
        return "".join(node.itertext()).strip()

    for article in root.findall(".//PubmedArticle")[:max_results]:
        pmid    = _text(article, ".//PMID")
        title   = _text(article, ".//ArticleTitle")
        journal = (_text(article, ".//ISOAbbreviation")
                   or _text(article, ".//Journal/Title"))
        year    = (_text(article, ".//PubDate/Year")
                   or _text(article, ".//PubDate/MedlineDate")[:4])
        lnames  = [n.text or "" for n in article.findall(".//LastName")]
        authors = ", ".join(lnames[:3]) + (" et al." if len(lnames) > 3 else "")
        abs_parts = ["".join(n.itertext()).strip()
                     for n in article.findall(".//AbstractText")]
        abstract  = " ".join(abs_parts)[:500]
        if pmid and title:
            articles.append({"pmid": pmid, "title": title, "authors": authors,
                "journal": journal, "year": year, "abstract": abstract,
                "url": f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/"})
    return articles


async def pubmed_multi(queries: list[str], per_query: int = 4) -> list[dict]:
    """Run multiple PubMed searches concurrently, deduplicate by PMID."""
    tasks = [pubmed_search(q, per_query) for q in queries[:5]]
    results_nested = await asyncio.gather(*tasks, return_exceptions=True)
    seen, out = set(), []
    for res in results_nested:
        if isinstance(res, list):
            for art in res:
                if art["pmid"] not in seen:
                    seen.add(art["pmid"])
                    out.append(art)
    return out


# ══════════════════════════════════════════════════════════════
# 4. OPENTARGETS (GraphQL)
# ══════════════════════════════════════════════════════════════
OT_URL = "https://api.platform.opentargets.org/api/v4/graphql"

OT_QUERY = """
query GeneInfo($ensemblId: String!) {
  target(ensemblId: $ensemblId) {
    id
    approvedSymbol
    approvedName
    biotype
    associatedDiseases(page: {index: 0, size: 5}) {
      rows {
        disease { id name }
        score
        datatypesScores { id score }
      }
    }
    knownDrugs(size: 5) {
      rows {
        drug { id name maximumClinicalTrialPhase }
        disease { name }
        phase
        status
      }
    }
  }
}
"""

OT_ID_QUERY = """
query SearchGene($q: String!) {
  search(queryString: $q, entityNames: ["target"], page: {index: 0, size: 1}) {
    hits { id }
  }
}
"""

async def _ot_get_ensembl(symbol: str, client: httpx.AsyncClient) -> Optional[str]:
    """Resolve gene symbol → Ensembl ID via OpenTargets search."""
    try:
        r = await client.post(OT_URL,
            json={"query": OT_ID_QUERY, "variables": {"q": symbol}})
        hits = r.json().get("data",{}).get("search",{}).get("hits",[])
        return hits[0]["id"] if hits else None
    except Exception:
        return None

async def opentargets_annotate(genes: list[str]) -> dict:
    """
    For each gene: top disease associations (with score),
    known drugs in clinical trials.
    """
    if not genes:
        return {}

    results = {}
    # Process top 15 genes to stay within rate limits
    async with httpx.AsyncClient(timeout=TIMEOUT) as client:
        for sym in genes[:15]:
            ensembl = await _ot_get_ensembl(sym, client)
            if not ensembl:
                continue
            try:
                r = await client.post(OT_URL,
                    json={"query": OT_QUERY, "variables": {"ensemblId": ensembl}})
                r.raise_for_status()
                tgt = r.json().get("data",{}).get("target")
                if not tgt:
                    continue

                diseases = []
                for row in tgt.get("associatedDiseases",{}).get("rows",[]):
                    diseases.append({
                        "name":  row["disease"]["name"],
                        "score": round(row.get("score",0), 3),
                    })

                drugs = []
                for row in tgt.get("knownDrugs",{}).get("rows",[]):
                    drugs.append({
                        "drug":    row["drug"]["name"],
                        "disease": row.get("disease",{}).get("name",""),
                        "phase":   row.get("phase", row["drug"].get("maximumClinicalTrialPhase","")),
                        "status":  row.get("status",""),
                    })

                results[sym] = {
                    "ensembl":  ensembl,
                    "name":     tgt.get("approvedName",""),
                    "biotype":  tgt.get("biotype",""),
                    "diseases": diseases,
                    "drugs":    drugs,
                }
            except Exception:
                continue
            await asyncio.sleep(0.1)  # gentle rate limiting

    return results


# ══════════════════════════════════════════════════════════════
# MASTER PIPELINE — runs all 4 DBs, returns structured context
# ══════════════════════════════════════════════════════════════

async def run_pipeline(features: dict, pubmed_keywords: str = "neurodegeneration OR Alzheimer OR Parkinson") -> dict:
    """
    Takes extracted features dict, runs all 4 database queries,
    returns a rich context dict ready for Claude to synthesize.
    """
    # Collect all gene symbols
    all_genes = list({
        *[d.get("gene") or d.get("id","") for d in features.get("snps",[])],
        *[d.get("id","") for d in features.get("degs",[])],
        *[d.get("gene") or d.get("id","") for d in features.get("cpgs",[])],
        *[d.get("gene","") for d in features.get("mutations",[])],
    })
    all_genes = [g for g in all_genes if g and len(g) > 1][:100]

    if not all_genes:
        # Demo genes for neurodegeneration
        all_genes = ["APOE","MAPT","SNCA","GBA","LRRK2","CLU","BIN1",
                     "PICALM","CR1","TREM2","APP","PSEN1","PINK1","PARK7"]

    # Top genes for heavier queries
    top_genes = all_genes[:30]
    top_degs  = [d["id"] for d in features.get("degs",[])[:50]]
    enrich_genes = list({*top_genes, *top_degs})[:150]

    # ── Run Enrichr + MyGene concurrently (fast) ──────────────
    enrichr_res, mygene_res = await asyncio.gather(
        enrichr_query(enrich_genes),
        mygene_annotate(top_genes),
        return_exceptions=True,
    )
    if isinstance(enrichr_res, Exception): enrichr_res = {}
    if isinstance(mygene_res,  Exception): mygene_res  = {}

    # ── Build PubMed queries from top Enrichr pathways ────────
    pubmed_queries = []
    for lib in ["KEGG_2021_Human", "Reactome_2022", "GO_Biological_Process_2023"]:
        for hit in (enrichr_res.get(lib) or [])[:2]:
            term = hit.get("term","")
            if term:
                pubmed_queries.append(f'"{term}" AND ({pubmed_keywords})')

    # Fallback queries on top genes
    if not pubmed_queries:
        for g in top_genes[:4]:
            pubmed_queries.append(f'"{g}" AND ({pubmed_keywords})')

    # ── Run PubMed + OpenTargets concurrently ─────────────────
    pubmed_res, ot_res = await asyncio.gather(
        pubmed_multi(pubmed_queries[:6], per_query=4),
        opentargets_annotate(top_genes[:15]),
        return_exceptions=True,
    )
    if isinstance(pubmed_res, Exception): pubmed_res = []
    if isinstance(ot_res,     Exception): ot_res     = {}

    return {
        "genes":    all_genes,
        "enrichr":  enrichr_res,
        "mygene":   mygene_res,
        "pubmed":   pubmed_res,
        "opentargets": ot_res,
    }


# ══════════════════════════════════════════════════════════════
# BUILD CLAUDE CONTEXT — turns DB results into a rich prompt
# ══════════════════════════════════════════════════════════════

# Token budget: keep total context under ~10k tokens (~40k chars)
TOKEN_BUDGET = 9000
CHAR_BUDGET  = TOKEN_BUDGET * 4

def _trim(s, n):
    return (s[:n] + "...") if len(s) > n else s

def build_claude_context(features, db_results):
    NL = "\n"
    sections = []

    # Features
    feat = ["=== MULTI-OMICS FINDINGS ==="]
    snps = features.get("snps",[])
    degs = features.get("degs",[])
    cpgs = features.get("cpgs",[])
    muts = features.get("mutations",[])
    mets = features.get("metabolites",[])
    if snps:
        g = list({d.get("gene") for d in snps if d.get("gene")})[:15]
        feat.append("GWAS: " + str(len(snps)) + " sig SNPs. Top genes: " + ", ".join(g) + ". Best -log10p=" + str(snps[0].get("lp","?")))
    if degs:
        up = [d["id"] for d in degs if d.get("direction")=="up"][:10]
        dn = [d["id"] for d in degs if d.get("direction")=="down"][:6]
        feat.append("DEG: " + str(len(degs)) + " sig. Up: " + (", ".join(up) or "none") + ". Down: " + (", ".join(dn) or "none") + ".")
    if cpgs:
        hy = [d.get("gene") or d.get("id") for d in cpgs if d.get("hyper")][:6]
        ho = [d.get("gene") or d.get("id") for d in cpgs if not d.get("hyper")][:6]
        feat.append("CpG: " + str(len(cpgs)) + " sig. Hyper: " + (", ".join(filter(None,hy)) or "none") + ". Hypo: " + (", ".join(filter(None,ho)) or "none") + ".")
    if muts:
        feat.append("Hotspot mutations: " + ", ".join(
            m.get("gene","?") + m.get("type","") + "(n=" + str(m.get("count","")) + ")" for m in muts[:8]))
    if mets:
        feat.append("Metabolites: " + ", ".join(
            m["name"] + "(FC=" + str(m.get("fc","?")) + ")" for m in mets[:8]))
    if not any([snps,degs,cpgs,muts,mets]):
        feat.append("Demo: APOE, MAPT, SNCA, GBA, LRRK2, CLU, BIN1, PICALM, CR1, TREM2")
    sections.append(NL.join(feat))

    # Enrichr
    enrichr = db_results.get("enrichr", {})
    if enrichr and not enrichr.get("error"):
        pw = ["=== PATHWAY ENRICHMENT (Enrichr) ==="]
        for lib in ["KEGG_2021_Human","Reactome_2022","GO_Biological_Process_2023","DisGeNET"]:
            hits = (enrichr.get(lib) or [])[:3]
            if not hits: continue
            pw.append(lib.split("_")[0] + ":")
            for h in hits:
                pw.append("  " + _trim(h["term"],60) + " adj.p=" + str(round(h["adjp"],4)) + " genes:[" + ", ".join(h["genes"][:5]) + "]")
        sections.append(NL.join(pw))

    # MyGene (no summaries)
    mygene = db_results.get("mygene", {})
    if mygene and not mygene.get("error"):
        mg = ["=== GENE ANNOTATIONS (MyGene.info) ==="]
        for sym, ann in list(mygene.items())[:12]:
            parts = [sym + ": " + _trim(ann.get("name",""),50)]
            if ann.get("diseases"):
                parts.append("diseases: " + "; ".join(_trim(str(d),40) for d in ann["diseases"][:2]))
            if ann.get("kegg_pathways"):
                parts.append("KEGG: " + ", ".join(_trim(str(p),35) for p in ann["kegg_pathways"][:2]))
            mg.append("  " + " | ".join(parts))
        sections.append(NL.join(mg))

    # PubMed - title + URL only, no abstracts
    pubmed = db_results.get("pubmed", [])
    if pubmed:
        pm = ["=== LITERATURE (PubMed, " + str(min(len(pubmed),8)) + " articles) ==="]
        for i, art in enumerate(pubmed[:8], 1):
            pm.append("[" + str(i) + "] " + art.get("authors","") + ". " +
                      _trim(art.get("title",""),80) + " " +
                      art.get("journal","") + " (" + art.get("year","") + ")." +
                      " URL:" + art.get("url",""))
        sections.append(NL.join(pm))

    # OpenTargets - top disease + drug only
    ot = db_results.get("opentargets", {})
    if ot:
        ot_lines = ["=== DISEASE ASSOCIATIONS & DRUGS (OpenTargets) ==="]
        for sym, info in list(ot.items())[:10]:
            top_dis  = info.get("diseases",[])[0] if info.get("diseases") else None
            top_drug = info.get("drugs",[])[0]    if info.get("drugs")    else None
            parts = [sym]
            if top_dis:
                parts.append("top disease: " + _trim(str(top_dis["name"]),40) + "(score=" + str(top_dis["score"]) + ")")
            if top_drug:
                parts.append("drug: " + _trim(str(top_drug["drug"]),30) + " phase" + str(top_drug["phase"]))
            ot_lines.append("  " + " | ".join(parts))
        sections.append(NL.join(ot_lines))

    full = (NL + NL).join(sections)
    if len(full) > CHAR_BUDGET:
        full = full[:CHAR_BUDGET] + NL + "[truncated]"
    return full



def build_pubmed_refs(pubmed: list[dict]) -> list[dict]:
    """Format PubMed results as numbered reference list."""
    refs = []
    for i, art in enumerate(pubmed[:12], 1):
        refs.append({
            "num":      i,
            "title":    art.get("title",""),
            "authors":  art.get("authors",""),
            "journal":  art.get("journal",""),
            "year":     art.get("year",""),
            "url":      art.get("url", f"https://pubmed.ncbi.nlm.nih.gov/{art.get('pmid','')}"),
            "abstract": art.get("abstract",""),
        })
    return refs
