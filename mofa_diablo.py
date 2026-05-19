"""
OmicLens — MOFA+ and DIABLO integration
Pure Python: numpy + scipy ONLY. Zero sklearn/pandas dependency.
Compatible with Python 3.9+ and any numpy version.

MOFA+ (Multi-Omics Factor Analysis): Argelaguet et al. 2018
DIABLO (multi-block PLS):            Singh et al. 2019
"""

import numpy as np
from scipy import linalg
from typing import Optional
import warnings
warnings.filterwarnings("ignore")


# ══════════════════════════════════════════════════════════════════
# Internal helpers
# ══════════════════════════════════════════════════════════════════

def _center_scale(X):
    mu = np.nanmean(X, axis=0)
    sd = np.nanstd(X, axis=0)
    sd[sd < 1e-12] = 1.0
    return (X - mu) / sd

def _impute_mean(X):
    col_means = np.nanmean(X, axis=0)
    inds = np.where(np.isnan(X))
    X_out = X.copy()
    X_out[inds] = np.take(col_means, inds[1])
    return X_out

def _pls1_nipals(X, y):
    """PLS1 via NIPALS — pure numpy. Returns (weights, scores)."""
    y = y - y.mean()
    w = X.T @ y
    wn = np.linalg.norm(w)
    if wn < 1e-12:
        return np.zeros(X.shape[1]), np.zeros(X.shape[0])
    w = w / wn
    t = X @ w
    tn = np.linalg.norm(t)
    if tn > 1e-12:
        t = t / tn
    return w, t

def _group_encode(groups):
    classes = sorted(set(groups))
    Y = np.zeros((len(groups), len(classes)))
    for i, g in enumerate(groups):
        Y[i, classes.index(g)] = 1.0
    return Y, classes


# ══════════════════════════════════════════════════════════════════
# MOFA+
# ══════════════════════════════════════════════════════════════════

def run_mofa(layers, feature_names, sample_names, n_factors=5, **_):
    layer_names = list(layers.keys())
    n_samples   = len(sample_names)
    n_factors   = min(n_factors, n_samples - 1, 15)

    mats = {}
    for ln in layer_names:
        X = np.array(layers[ln], dtype=float)
        if X.ndim != 2:
            raise ValueError(f"Layer '{ln}' must be 2D, got shape {X.shape}")
        if X.shape[0] != n_samples:
            X = X.T
        if X.shape[0] != n_samples:
            raise ValueError(
                f"Layer '{ln}' has {X.shape[0]} rows but expected {n_samples} samples. "
                f"All layers must have the same number of rows (samples)."
            )
        X = _impute_mean(X)
        X = _center_scale(X)
        mats[ln] = X

    X_concat = np.hstack([mats[ln] for ln in layer_names])
    U, S, Vt  = linalg.svd(X_concat, full_matrices=False)
    n_factors  = min(n_factors, len(S))
    factors_raw = U[:, :n_factors] * S[:n_factors]

    weights = {}
    for ln in layer_names:
        X   = mats[ln]
        FtF = factors_raw.T @ factors_raw + np.eye(n_factors) * 1e-6
        W   = linalg.solve(FtF, factors_raw.T @ X)
        lam = 0.1 * np.max(np.abs(W))
        W   = np.sign(W) * np.maximum(np.abs(W) - lam, 0)
        weights[ln] = W.T

    fsd = factors_raw.std(axis=0)
    fsd[fsd < 1e-12] = 1.0
    factors = factors_raw / fsd

    var_explained = {}
    for ln in layer_names:
        X = mats[ln]; ss_tot = float(np.sum(X**2)) + 1e-12
        ve = []
        for k in range(n_factors):
            Xhat  = factors_raw[:, k:k+1] @ weights[ln][:, k:k+1].T
            ve.append(round(max(0.0, 1.0 - float(np.sum((X-Xhat)**2))/ss_tot), 4))
        var_explained[ln] = ve

    top_features = {}
    for ln in layer_names:
        fn = feature_names.get(ln, [f"f{i}" for i in range(weights[ln].shape[0])])
        top_features[ln] = {}
        for k in range(n_factors):
            wk  = weights[ln][:, k]
            idx = np.argsort(np.abs(wk))[::-1][:10]
            top_features[ln][f"Factor{k+1}"] = [
                {"feature": str(fn[i]) if i < len(fn) else f"f{i}",
                 "weight":  round(float(wk[i]), 4)}
                for i in idx if abs(wk[i]) > 1e-6
            ]

    total_ve = [
        round(float(np.mean([var_explained[ln][k] for ln in layer_names])), 4)
        for k in range(n_factors)
    ]
    corr = np.corrcoef(factors.T); np.fill_diagonal(corr, 0)

    return {
        "factors":                  factors.tolist(),
        "factor_labels":            [f"Factor{k+1}" for k in range(n_factors)],
        "sample_names":             sample_names,
        "layer_names":              layer_names,
        "weights":                  {ln: weights[ln].tolist() for ln in layer_names},
        "feature_names":            feature_names,
        "variance_explained":       var_explained,
        "total_variance_explained": total_ve,
        "factor_correlations":      corr.tolist(),
        "top_features":             top_features,
        "n_factors":                n_factors,
        "n_samples":                n_samples,
    }


# ══════════════════════════════════════════════════════════════════
# DIABLO — pure numpy, no sklearn
# ══════════════════════════════════════════════════════════════════

def run_diablo(layers, feature_names, sample_names, groups,
               n_components=3, keepX=None, **_):
    layer_names  = list(layers.keys())
    n_samples    = len(sample_names)
    classes      = sorted(set(groups))
    n_groups     = len(classes)
    n_components = max(1, min(n_components, n_samples - n_groups, n_groups + 1, 10))
    if keepX is None:
        keepX = {ln: 15 for ln in layer_names}

    mats = {}
    for ln in layer_names:
        X = np.array(layers[ln], dtype=float)
        if X.ndim != 2:
            raise ValueError(f"Layer '{ln}' must be 2D, got shape {X.shape}")
        if X.shape[0] != n_samples:
            X = X.T
        if X.shape[0] != n_samples:
            raise ValueError(
                f"Layer '{ln}' has {X.shape[0]} rows but expected {n_samples} samples."
            )
        X = _impute_mean(X)
        X = _center_scale(X)
        mats[ln] = X

    Y, classes = _group_encode(groups)

    loadings   = {ln: np.zeros((mats[ln].shape[1], n_components)) for ln in layer_names}
    scores_all = np.zeros((n_samples, n_components))
    X_res = {ln: mats[ln].copy() for ln in layer_names}
    Y_res = Y.copy()

    for comp in range(n_components):
        block_scores = []

        for ln in layer_names:
            Xr = X_res[ln]
            # Use first SVD component of X^T Y_res as the PLS direction
            # (avoids cancellation when Y columns are complementary one-hot)
            XtY = Xr.T @ Y_res   # [n_features × n_classes]
            if XtY.shape[1] == 1:
                w_agg = XtY[:, 0]
            else:
                # Take direction of max covariance via SVD of X^T Y
                try:
                    U_xy, _, _ = np.linalg.svd(XtY, full_matrices=False)
                    w_agg = U_xy[:, 0]
                except Exception:
                    w_agg = XtY.sum(axis=1)
            wn = np.linalg.norm(w_agg)
            if wn < 1e-12:
                block_scores.append(np.zeros(n_samples))
                continue
            w_agg = w_agg / wn
            t_agg = Xr @ w_agg
            tn = np.linalg.norm(t_agg)
            if tn > 1e-12: t_agg = t_agg / tn
            # Sparsity
            k = min(keepX.get(ln, 15), len(w_agg))
            idx_k = np.argsort(np.abs(w_agg))[::-1][:k]
            w_sp  = np.zeros_like(w_agg)
            w_sp[idx_k] = w_agg[idx_k]
            block_scores.append(t_agg)

        t_con = np.mean(block_scores, axis=0)
        ts = np.std(t_con)
        if ts > 1e-12: t_con = t_con / ts
        scores_all[:, comp] = t_con

        for ln in layer_names:
            denom = float(t_con @ t_con) + 1e-12
            p = (X_res[ln].T @ t_con) / denom
            k = min(keepX.get(ln, 15), len(p))
            idx_k = np.argsort(np.abs(p))[::-1][:k]
            p_sp  = np.zeros_like(p)
            p_sp[idx_k] = p[idx_k]
            loadings[ln][:, comp] = p_sp
            X_res[ln] = X_res[ln] - np.outer(t_con, p_sp)

        q = (Y_res.T @ t_con) / (float(t_con @ t_con) + 1e-12)
        Y_res = Y_res - np.outer(t_con, q)

    # Selected features
    selected_features = {}
    for ln in layer_names:
        fn = feature_names.get(ln, [f"f{i}" for i in range(loadings[ln].shape[0])])
        selected_features[ln] = {}
        for comp in range(n_components):
            lk  = loadings[ln][:, comp]
            nz  = np.where(np.abs(lk) > 1e-9)[0]
            nzs = nz[np.argsort(np.abs(lk[nz]))[::-1]]
            selected_features[ln][f"Comp{comp+1}"] = [
                {"feature": str(fn[i]) if i < len(fn) else f"f{i}",
                 "loading":  round(float(lk[i]), 4)}
                for i in nzs
            ]

    # Group separation
    group_idx = {g: [i for i, gi in enumerate(groups) if gi == g] for g in classes}
    group_centroids = {
        g: [float(np.mean(scores_all[idx, c])) for c in range(n_components)]
        for g, idx in group_idx.items()
    }
    group_separation = []
    for comp in range(n_components):
        t = scores_all[:, comp]
        gm = float(np.mean(t))
        ssb = sum(len(idx)*(float(np.mean(t[idx]))-gm)**2 for idx in group_idx.values())
        sst = float(np.sum((t-gm)**2)) + 1e-12
        group_separation.append(round(ssb/sst, 4))

    # Explained variance per layer
    explained_variance = {}
    for ln in layer_names:
        X0 = mats[ln]; ss0 = float(np.sum(X0**2)) + 1e-12
        ev = []
        for comp in range(n_components):
            Xhat  = np.outer(scores_all[:, comp], loadings[ln][:, comp])
            ev.append(round(max(0.0, 1.0 - float(np.sum((X0-Xhat)**2))/ss0), 4))
        explained_variance[ln] = ev

    cross_corr = _cross_correlations(mats, loadings, feature_names, layer_names, n_components)

    return {
        "components":         scores_all.tolist(),
        "comp_labels":        [f"Comp{c+1}" for c in range(n_components)],
        "sample_names":       sample_names,
        "groups":             groups,
        "class_labels":       classes,
        "layer_names":        layer_names,
        "loadings":           {ln: loadings[ln].tolist() for ln in layer_names},
        "feature_names":      feature_names,
        "selected_features":  selected_features,
        "explained_variance": explained_variance,
        "group_separation":   group_separation,
        "group_centroids":    group_centroids,
        "cross_correlations": cross_corr,
        "n_components":       n_components,
        "n_samples":          n_samples,
        "n_groups":           n_groups,
    }


def _cross_correlations(mats, loadings, feature_names, layer_names, n_components):
    edges = []
    for comp in range(min(n_components, 2)):
        tops = {}
        for ln in layer_names:
            lk  = loadings[ln][:, comp]
            idx = np.argsort(np.abs(lk))[::-1][:8]
            fn  = feature_names.get(ln, [])
            tops[ln] = [(i, str(fn[i]) if i < len(fn) else f"f{i}")
                        for i in idx if abs(lk[i]) > 1e-9]
        for i, la in enumerate(layer_names):
            for lb in layer_names[i+1:]:
                for (ia, fa) in tops.get(la, [])[:5]:
                    for (ib, fb) in tops.get(lb, [])[:5]:
                        xa = mats[la][:, ia]; xb = mats[lb][:, ib]
                        if xa.std() < 1e-10 or xb.std() < 1e-10: continue
                        r = float(np.corrcoef(xa, xb)[0, 1])
                        if abs(r) > 0.3:
                            edges.append({"from_layer": la, "from_feature": fa,
                                          "to_layer": lb,  "to_feature":   fb,
                                          "correlation": round(r, 3), "component": comp+1})
    edges.sort(key=lambda e: abs(e["correlation"]), reverse=True)
    return edges[:40]
