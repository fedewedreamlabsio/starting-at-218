const queue = document.querySelector('#queue');
const notice = document.querySelector('#notice');

for (const form of document.querySelectorAll('.scan')) {
  form.addEventListener('submit', (event) => {
    if (!event.submitter) return;
    event.submitter.disabled = true;
    event.submitter.textContent = event.submitter.dataset.pending ?? 'Scanning…';
  });
}

queue?.addEventListener('submit', async (event) => {
  if (!event.target.matches('.decision')) return;
  event.preventDefault();
  const form = event.target;
  const card = form.closest('.card');
  const buttons = card.querySelectorAll('button');
  for (const button of buttons) button.disabled = true;

  try {
    const response = await fetch(form.action, { method: 'POST', headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error('Review request failed');
    const result = await response.json();
    if (card.contains(document.activeElement) || document.activeElement === document.body) {
      const neighbor = card.nextElementSibling ?? card.previousElementSibling;
      (neighbor?.querySelector('a') ?? document.querySelector('#title')).focus({ preventScroll: true });
    }
    card.remove();
    document.querySelector('#all-count').textContent = result.total;
    document.querySelector('#verified-count').textContent = result.verified;
    document.querySelector('#empty').hidden = Boolean(queue.children.length);
    notice.textContent = result.updated ? 'Review saved.' : 'This candidate has already been reviewed.';
  } catch {
    for (const button of buttons) button.disabled = false;
    notice.textContent = 'Could not save your review. Try again.';
    event.submitter.focus({ preventScroll: true });
  }
});

window.addEventListener('pageshow', (event) => {
  if (event.persisted) window.location.reload();
});

document.querySelector('[data-reverse-replies]')?.addEventListener('change', event => {
  event.target.form.requestSubmit();
});

if (document.querySelector('[data-reverse-progress]')) window.setTimeout(() => window.location.reload(), 2500);

// Refresh local activity views without triggering an X request.
if (document.querySelector('[data-activity]')) {
  setInterval(() => {
    if (!document.hidden && !document.querySelector('details[open]')) location.reload();
  }, 60_000);
}

function inspectInterval(svg, index) {
  const bars = svg.querySelectorAll('rect');
  const selected = Math.max(0, Math.min(bars.length - 1, index));
  svg.querySelector('.selected')?.classList.remove('selected');
  bars[selected].classList.add('selected');
  svg.dataset.index = selected;
  svg.parentElement.querySelector('output').textContent = bars[selected].dataset.label;
}
document.querySelectorAll('.activity-plot svg').forEach(svg => {
  function pointer(event) {
    const box = svg.getBoundingClientRect();
    inspectInterval(svg, Math.floor((event.clientX - box.left) / box.width * svg.querySelectorAll('rect').length));
  }
  svg.addEventListener('pointermove', pointer);
  svg.addEventListener('click', pointer);
  svg.addEventListener('keydown', event => {
    if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const current = Number(svg.dataset.index ?? svg.querySelectorAll('rect').length - 1);
    inspectInterval(svg, current + (event.key === 'ArrowRight' ? 1 : -1));
  });
});
