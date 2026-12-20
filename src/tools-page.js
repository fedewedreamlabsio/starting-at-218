import { reviewShell } from './review-page.js';
import { icon } from './icons.js';

const store = 'https://chromewebstore.google.com/detail/breakouts-for-x/ngogebkjlpplflajpbmcfknkpanjpjja';

export function breakoutPage(spend) {
  return reviewShell('Breakouts', 'breakouts', `<section class="heading"><div>
    <h1>Breakouts</h1><p>Find unusual posts in For You and X Lists as you scroll.</p></div>
    <a class="btn primary" target="_blank" rel="noreferrer" href="${store}">Get for Chrome ${icon('link',15)}</a></section>
    <section class="board">
      <div class="setup-title">${icon('window',19)}<h2>Chrome side panel</h2></div>
      <ol class="guide-list">
        <li><span>01</span><div><h3>Install Breakouts for X</h3><p>Pin the extension in Chrome, then reload <a target="_blank" rel="noreferrer" href="https://x.com/home">X ${icon('link',13)}</a> and choose Enable Breakouts.</p></div></li>
        <li><span>02</span><div><h3>Open For You or a List</h3><p>Green compares total views with the creator’s usual reach. Amber compares hourly pace with other posts in this feed. Click a flag to see the numbers.</p></div></li>
        <li><span>03</span><div><h3>Try Early</h3><p>By default, Early shows flagged posts under two hours old with at most 25 replies. Adjust either limit in the side panel.</p></div></li>
      </ol>
    </section>
    <section class="hook-section"><h2>Already installed?</h2>
      <p>Keep using your current installation. The extension works with posts already loaded in Chrome. It needs no X API credits. Settings and saved posts stay in your browser profile.</p>
      <p>To load the included source instead, follow the <a target="_blank" rel="noreferrer" href="https://github.com/fedewedreamlabsio/starting-at-218/tree/main/03-breakouts">unpacked extension guide ${icon('link',13)}</a>.</p></section>`, spend);
}
