<div align="center">

# 🧬 OmicLens

### Multi-Omics Integration and Visualization Platform

*6 omic layers · 18 interactive plots · AI narrative via Claude*

---

</div>

## Quick Start

```bash
# 1 — Clone or unzip the project
cd OmicLens

# 2 — Add your Anthropic API key (OPTIONAL - only for AI feature)
cp .env.example .env
# Edit .env → set ANTHROPIC_API_KEY=sk-ant-...

# 3 — Launch (auto-installs dependencies)
./start.sh          # macOS / Linux
start.bat           # Windows
```
Automatically Open **http://localhost:8000** in your browser.

> **No API key?** The platform runs fully in demo mode — all 18 plots render with realistic synthetic data. AI features (interpretation, report narrative, plot chat) require an Anthropic key.

---

## Overview

OmicLens is a self-hosted, single-page bioinformatics platform that integrates six omic layers into a unified visual workspace. Load your CSV data, explore it interactively, link genes across plots with one click, and generate a publication-ready HTML report with an AI-written narrative.

```
Browser  ←→  FastAPI (main.py)  ←→  Anthropic Claude API
                    ↕
          bio_pipeline.py   mofa_diablo.py
        (Enrichr, PubMed,  (MOFA+, DIABLO
         OpenTargets, MyGene)  pure NumPy/SciPy)
```

---

## Plot Catalogue

### 🟡 Genomics
| Plot | Key | Description | CSV Columns |
|------|-----|-------------|-------------|
| **Manhattan Plot** | `manhattan` | GWAS — SNP significance across chromosomes with zoom/pan | `chr`, `pos`, `pvalue/−log10p` · optional: `gene` |
| **Lollipop Plot** | `lollipop` | Somatic mutations on protein domain architecture | `pos (aa)`, `type`, `count` · optional: `domain_name`, `domain_start`, `domain_end`, `gene` |
| **Rainfall Plot** | `rainfall` | Inter-mutation distance — detects kataegis hypermutation | `pos`, `type (e.g. C>T)` |

### 🔵 Epigenomics
| Plot | Key | Description | CSV Columns |
|------|-----|-------------|-------------|
| **CpG Volcano** | `cpgvolcano` | Differentially methylated sites: Δβ vs −log₁₀p with zoom | `probe_id`, `delta_beta`, `pvalue` · optional: `gene` |
| **ChromHMM Track** | `chromhmm` | 15-state chromatin segmentation with RefSeq gene track | `chrom`, `chromStart`, `chromEnd`, `state (1-15)` · optional: `cellType` |
| **ChIP-seq / ATAC-seq** | `chipseq` | Peak signal tracks across multiple marks/samples | `track`, `start`, `end`, `signal` |

### 🟢 Transcriptomics
| Plot | Key | Description | CSV Columns |
|------|-----|-------------|-------------|
| **Volcano Plot** | `volcano` | DEG analysis: log₂FC vs −log₁₀p with zoom/pan | `gene_id`, `log2FC`, `pvalue/padj` |
| **Expression Heatmap** | `heatmap` | Clustered gene expression matrix (hierarchical) | First col = gene, remaining cols = samples |
| **UMAP Embedding** | `umap` | Single-cell RNA-seq dimensionality reduction | `UMAP_1`, `UMAP_2`, `cluster` + one col per gene (wide matrix) |

### 🟣 Proteomics
| Plot | Key | Description | CSV Columns |
|------|-----|-------------|-------------|
| **Protein 3D Viewer** | `protein3d` | AlphaFold structure with pLDDT coloring, multiple representations | Enter UniProt accession (e.g. `P37840`) or upload `.pdb` |
| **Protein Volcano** | `protvolcano` | Protein-level FC vs significance with PTM annotation | `protein_id`, `log2FC`, `pvalue` · optional: `ptm_site`, `ptm_type` |
| **PPI Network** | `ppi` | Protein–protein interaction network with community detection | `protein_a`, `protein_b`, `score (0–1)`, `type` |

### 🟠 Metabolomics
| Plot | Key | Description | CSV Columns |
|------|-----|-------------|-------------|
| **Metabolite Volcano** | `metvolcano` | Differential metabolites: log₂FC vs −log₁₀p with VIP score | `metabolite_name`, `log2FC`, `pvalue` · optional: `vip_score`, `gene` |

### 🔷 Spatial
| Plot | Key | Description | Input |
|------|-----|-------------|-------|
| **Spatial Transcriptomics** | `spatial_viewer` | 10x Visium — H&E background, gene expression overlay, cluster map | `tissue_positions.csv`, `matrix.mtx`, `barcodes.tsv`, `features.tsv`, optional: `tissue_hires_image.png`, `scalefactors_json.json` |

### ⚛ Multi-Omics Integration
| Plot | Key | Description |
|------|-----|-------------|
| **Multi-Omics Circos** | `multicircos` | Integrated SNP · CpG · DEG rings — auto-pulls from loaded sibling plots |
| **UpSet Plot** | `upset` | Intersections of significant features across omic layers |
| **MOFA+ & DIABLO** | *(modal)* | Factor analysis + biomarker discovery — upload 2+ CSV omic layers |

---

## Cross-Omics Gene Inspector

Click any data point on any plot (or use the **🔍 Gene Search** button) to open the **Gene Inspector** — a panel that searches the gene/metabolite across every loaded omic layer simultaneously.

- Clicking a card navigates to that plot and highlights the corresponding data point
- The inspector shows significance status, fold change, and key statistics per layer
- Works with gene, protein and metabolite names

**Special behaviours per plot:**
- `protein3d` → navigates and loads the corresponding AlphaFold structure
- `umap` → activates gene expression overlay mode
- `spatial_viewer` → activates gene expression coloring on the tissue map

---

## MOFA+ & DIABLO Integration

Open via the **⚛** button in the header. Upload 2 or more CSV omic layers (each: `sample_id` + `group` + feature columns) and click **Run**.

- **MOFA+** (Argelaguet et al. 2018) — multi-omics factor analysis: variance explained per factor per layer, top feature weights
- **DIABLO** (Singh et al. 2019) — supervised multi-block PLS for biomarker discovery: group separation per component, selected features

> ⚠ **These are pure NumPy/SciPy approximations** for exploration. For publication results validate with `mofapy2` and `mixOmics`.

Click **Include in report** to add the integration results to your multi-omics report.

---

## Report & Export

### Building a Report
1. Navigate to any plot and click **＋ Add to report** — the current view is captured as a high-resolution PNG (2× retina)
2. Repeat for as many plots as desired
3. Open the **Report modal** (📄 button in header)
4. Optionally: run **✦ Generate Analysis** for the AI narrative
5. Click **⬇ HTML** to download a self-contained report file

### Export Formats
| Format | How | Notes |
|--------|-----|-------|
| **SVG** | ↓ SVG button | Vector |
| **PNG** | ↓ PNG button | 2× retina canvas render |
| **CSV** | ↓ CSV button | Significant hits at current thresholds (Manhattan, Volcano, CpG, MetVolcano, Proteomics, Heatmap) |
| **HTML Report** | Report modal → ⬇ HTML | Self-contained: embedded PNG plots, AI narrative, references |

### Report Undo
Removing a plot from the report shows a **4-second "Undo"** toast — click it to restore the snapshot.

---

## AI Features

All AI features are powered by **Claude** (Anthropic). Select your research domain in the Report modal before generating to contextualise the output.

### Research Domains
| Domain | Tailored for |
|--------|-------------|
| Neurodegeneration | Alzheimer, Parkinson, ALS, Huntington |
| Oncology | Cancer biology, tumour genomics |
| Immunology | Immune system, autoimmune, inflammation |
| Cardiovascular | Cardiac biology, atherosclerosis |
| Microbiome | Host-microbiome, metagenomics |
| Metabolism / Diabetes | Metabolic disease, insulin resistance |
| General / Custom | Systems biology, integrative genomics |

### Plot Chat
After interpretation, the right panel becomes a **multi-turn chat** anchored to the current plot. Ask follow-up questions about specific genes, outliers, or clusters. History is capped at 12 turns per plot.

### AI Report
Open the **Report modal** → select domain → click **✦ Generate Analysis**. Claude:
1. Queries Enrichr for pathway enrichment across your loaded plots
2. Searches PubMed for relevant literature
3. Queries OpenTargets and MyGene for gene–disease associations
4. Writes a structured scientific narrative with inline citations

---

## AI Configuration

All settings live in `.env` (copy from `.env.example`):

```env
# Required for AI features
ANTHROPIC_API_KEY=sk-ant-...

# Optional: protect AI endpoints with a shared token
OMICLENS_ACCESS_TOKEN=your-secret-token

# Optional: rate limiting (requests per IP per minute, 0 = disabled)
RATE_LIMIT_RPM=10

# Optional: CORS origins (comma-separated, default = *)
ALLOWED_ORIGINS=*
```

If `OMICLENS_ACCESS_TOKEN` is set, all API requests must include the header:
```
X-OmicLens-Token: your-secret-token
```

---

## Architecture

```
OmicLens/
├── main.py              # FastAPI backend — AI proxy, MOFA/DIABLO, AlphaFold proxy
├── bio_pipeline.py      # Enrichr · PubMed · OpenTargets · MyGene enrichment
├── mofa_diablo.py       # Pure NumPy/SciPy MOFA+ and DIABLO implementations
├── requirements.txt     # Python dependencies
├── start.sh / start.bat # Launch scripts (create venv, install deps, start server)
├── .env.example         # Environment variable template
└── static/
    ├── index.html       # Entire frontend — ~9,300 lines, single file
    ├── css/
    │   └── main.css     # All styles — dark theme, CSS variables, animations
    └── js/
        ├── session.js   # IndexedDB persistence — userData, snapshots, app state
        └── security.js  # XSS sanitization for user-generated content
```

### Backend Endpoints
| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/` | Serves `index.html` |
| `GET` | `/api/health` | Status, version, auth info |
| `GET` | `/api/ai/status` | Whether AI is enabled (key present) |
| `GET` | `/api/domains` | List of research domains |
| `GET` | `/api/info` | MOFA/DIABLO disclaimer, data sources |
| `GET` | `/api/refseq` | UCSC RefSeq gene proxy (ChromHMM track) |
| `GET` | `/api/alphafold/{uniprot_id}` | AlphaFold PDB proxy (CORS workaround) |
| `POST` | `/api/ai/report` | SSE stream — AI multi-omics report |
| `POST` | `/api/ai/plot` | SSE stream — per-plot interpretation |
| `POST` | `/api/ai/plot-chat` | SSE stream — multi-turn plot chat |
| `POST` | `/api/ai/chat` | Raw Claude proxy |
| `POST` | `/api/mofa` | MOFA+ factor analysis |
| `POST` | `/api/diablo` | DIABLO multi-block PLS |

### Session Persistence
User data (loaded CSVs), palette preferences, current plot, and report snapshots (including PNG thumbnails) survive page refresh via **IndexedDB** (`session.js`). Snapshots are stored with up to 2MB of PNG data per plot; if storage quota is exceeded, the fallback omits PNGs but retains metadata.

---

## Requirements

- **Python** 3.9+
- **Browser**: Chrome, Firefox, Edge (WebGL required for Protein 3D Viewer)
- **Anthropic API key**: required for AI features only

```
fastapi==0.115.5
uvicorn[standard]==0.32.1
httpx==0.28.1
python-dotenv==1.0.1
python-multipart==0.0.17
numpy>=1.24
scipy>=1.10
```

External CDNs loaded at runtime (requires internet on first use):
- **D3.js** v7.8.5 — all SVG charts
- **Chart.js** v4.4.1 — pLDDT profile chart
- **NGL.js** v2.1.0 — Protein 3D viewer (lazy-loaded only when opening that plot)

---

## Tips

**Zoom & Pan** — Manhattan, Volcano, Metabolite Volcano, and CpG Volcano support scroll-to-zoom and drag-to-pan. Double-click to reset.

**Click any data point** — opens the Gene Inspector cross-omics panel.

**Shift + Click any data point** — pin label on the plot.

**Large proteins** — the Protein 3D Viewer loads AlphaFold Fragment 1. For proteins >1,400 residues (e.g. LRRK2), a fragment warning is shown in the Structure Info panel.

**Genomic position** — OmicLens automatically detects the unit of genomic position columns (bp, kb, Mb) and converts to a consistent internal scale. You do not need to specify units in your CSV — just provide the raw values.

**Click 🌋 🌊 🦋 on the splash screen** — triggers a burst of gene tag particles.

---

## Disclaimer

OmicLens is a research exploration tool. Results should be validated with established bioinformatics pipelines before publication. The MOFA+ and DIABLO implementations are approximations for interactive exploration — not replacements for `mofapy2` or `mixOmics`.

---

<div align="center">

Built with FastAPI · D3.js · Claude (Anthropic) · AlphaFold · NumPy

</div>
