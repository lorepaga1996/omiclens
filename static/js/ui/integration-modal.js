/**
 * OmicLens — ui/integration-modal.js
 * Lifecycle of the MOFA+ / DIABLO integration modal (#integration-modal).
 *
 * The actual rendering of MOFA/DIABLO results is handled by
 * `plots/integration.js` — this module just opens/closes the modal
 * and injects the scientific disclaimer banners after the panel renders.
 *
 * The disclaimer is important: OmicLens implements MOFA+ and DIABLO as
 * pure NumPy approximations (SVD-based, not the full variational Bayesian
 * inference of mofapy2/mixOmics). The banners flag this honestly to users.
 */

import { integration } from '../plots/integration.js';

export function openIntegration() {
  const modal = document.getElementById('integration-modal');
  if (!modal) return;
  modal.classList.add('show');
  const box = document.getElementById('int-panel-box');
  if (box) integration(box);

  // Inject disclaimer banners 200 ms after open, once panel content exists.
  setTimeout(() => {
    const mofaTitle   = document.querySelector('#integration-inner [style*="MOFA+"]');
    const diabloTitle = document.querySelector('#integration-inner [style*="DIABLO"]');
    const disclaimerCSS = "font-size:9px;color:#3a4a6a;background:rgba(77,159,255,.06);" +
      "border:1px solid rgba(77,159,255,.18);border-radius:6px;padding:6px 8px;" +
      "margin-bottom:12px;line-height:1.4;font-family:'DM Mono',monospace;";

    if (mofaTitle && !mofaTitle.parentNode.querySelector('.mofa-disclaimer')) {
      const d = document.createElement('div');
      d.className = 'mofa-disclaimer';
      d.style.cssText = disclaimerCSS;
      d.innerHTML = '⚠ Pure-NumPy approximation of MOFA+ (Argelaguet et al. 2018). ' +
                    'Results may differ from <code>mofapy2</code>.';
      mofaTitle.insertAdjacentElement('afterend', d);
    }
    if (diabloTitle && !diabloTitle.parentNode.querySelector('.diablo-disclaimer')) {
      const d = document.createElement('div');
      d.className = 'diablo-disclaimer';
      // Re-tint (green) to distinguish DIABLO from MOFA+
      d.style.cssText = disclaimerCSS.replace('77,159,255', '0,212,120');
      d.innerHTML = '⚠ Pure-NumPy approximation of DIABLO (Singh et al. 2019). ' +
                    'Results may differ from <code>mixOmics</code>.';
      diabloTitle.insertAdjacentElement('afterend', d);
    }
  }, 200);
}

export function closeIntegration() {
  const modal = document.getElementById('integration-modal');
  if (modal) modal.classList.remove('show');
}
