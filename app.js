const CART_KEY = 'partyTrailerEnquiryCart';
const INTEREST_KEY = 'partyTrailerInterestLog';
const GOOGLE_FORM_ENDPOINT = 'https://docs.google.com/forms/d/e/1FAIpQLSfhN4PeCR4r94XZnBOigMHZxcUjeXBGc3cXwDbDfSrFpn8CEg/formResponse';
const MONTHS_PER_VIEW = 3;
let availabilityMonthOffset = 0;
const TRAILER_BASE = 'Alexandra';

function readCart() {
  try { return JSON.parse(localStorage.getItem(CART_KEY)) || []; }
  catch { return []; }
}

function saveCart(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
}

function recordInterest(action, addon) {
  const entry = { action, addon, at: new Date().toISOString() };
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event: 'party_trailer_interest', ...entry });
  const item = { item_name: addon, item_category: 'Trailer add-on' };
  if (typeof window.gtag === 'function') {
    if (action === 'added') {
      window.gtag('event', 'add_to_cart', { currency: 'NZD', items: [item] });
    } else if (action === 'removed') {
      window.gtag('event', 'remove_from_cart', { currency: 'NZD', items: [item] });
    }
  }
  try {
    const log = JSON.parse(localStorage.getItem(INTEREST_KEY)) || [];
    localStorage.setItem(INTEREST_KEY, JSON.stringify([...log, entry].slice(-100)));
  } catch { /* Cart still works if browser storage is unavailable. */ }
}

function renderCart() {
  const cart = readCart();
  const items = document.getElementById('cartItems');
  const selectedAddons = document.getElementById('selectedAddons');
  const counts = document.querySelectorAll('.cart-count');

  counts.forEach(count => { count.textContent = cart.length; });
  selectedAddons.value = cart.map(item => item.name).join(', ');
  items.innerHTML = cart.length
    ? cart.map(item => `<li><span>${item.name}</span><button type="button" class="remove-addon" data-addon="${item.name}">Remove</button></li>`).join('')
    : '<li>No add-ons selected yet.</li>';

  document.querySelectorAll('.add-on-btn').forEach(button => {
    const selected = cart.some(item => item.name === button.dataset.addon);
    button.textContent = selected ? 'Added to enquiry ✓' : 'Add to enquiry';
    button.classList.toggle('is-added', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
}

document.querySelectorAll('.add-on-btn').forEach(button => {
  button.addEventListener('click', () => {
    const cart = readCart();
    const name = button.dataset.addon;
    const existing = cart.findIndex(item => item.name === name);
    if (existing >= 0) {
      cart.splice(existing, 1);
      recordInterest('removed', name);
    } else {
      cart.push({ name });
      recordInterest('added', name);
    }
    saveCart(cart);
    renderCart();
  });
});

document.getElementById('cartItems').addEventListener('click', event => {
  const button = event.target.closest('.remove-addon');
  if (!button) return;
  const cart = readCart();
  const removed = cart.find(item => item.name === button.dataset.addon);
  recordInterest('removed', button.dataset.addon, removed?.price || 0);
  saveCart(cart.filter(item => item.name !== button.dataset.addon));
  renderCart();
});

document.getElementById('clearCart').addEventListener('click', () => {
  readCart().forEach(item => recordInterest('removed', item.name));
  saveCart([]);
  renderCart();
});

function submitBooking(event) {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget).entries());
  const date = new Date(`${data.date}T12:00:00`);
  const nights = Number(data.nights);
  const pickup = new Date(date);
  pickup.setDate(date.getDate() + nights);
  const details = [
    `Event locality: ${data.eventLocality.trim()}`,
    `Requested hire: ${nights} night${nights === 1 ? '' : 's'}, ${formatDate(date)} to ${formatDate(pickup)}. Timing to be confirmed.`,
    data.notes ? `Event details: ${data.notes.trim()}` : ''
  ].filter(Boolean).join('\n\n');
  const fields = {
    'entry.949351770': data.name.trim(),
    'entry.752131767': data.email.trim(),
    'entry.1252709417': data.phone.trim(),
    'entry.1380112863': TRAILER_BASE,
    'entry.1878896652_year': String(date.getFullYear()),
    'entry.1878896652_month': String(date.getMonth() + 1),
    'entry.1878896652_day': String(date.getDate()),
    'entry.424130541': data.addons || 'No add-ons selected',
    'entry.31177874': details
  };
  const request = document.createElement('form');
  request.action = GOOGLE_FORM_ENDPOINT;
  request.method = 'post';
  request.hidden = true;
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    request.append(input);
  }
  // Navigate to Google's real response page; an opaque fetch cannot prove success.
  document.body.append(request);
  request.submit();
  request.remove();
}

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatDate(date) {
  return date.toLocaleDateString('en-NZ', { day: 'numeric', month: 'long', year: 'numeric' });
}

function updateReservationSummary() {
  const dateInput = document.querySelector('input[name="date"]');
  const nightsInput = document.querySelector('input[name="nights"]');
  const timing = document.getElementById('reservationTiming');
  if (!dateInput?.value || !timing) {
    if (timing) timing.textContent = 'Choose a preferred drop-off date to see your requested hire dates.';
    return;
  }
  const dropOff = new Date(`${dateInput.value}T12:00:00`);
  const nights = Math.max(1, Number(nightsInput.value) || 1);
  const pickup = new Date(dropOff);
  pickup.setDate(pickup.getDate() + nights);
  timing.textContent = `${nights} night${nights === 1 ? '' : 's'}: requested drop-off ${formatDate(dropOff)} · requested pickup ${formatDate(pickup)}. Times to be confirmed.`;
}

function renderAvailability() {
  const calendar = document.getElementById('availabilityCalendar');
  if (!calendar) return;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dateInput = document.querySelector('input[name="date"]');
  dateInput.min = dateKey(today);
  const months = Array.from({ length: MONTHS_PER_VIEW }, (_, index) => new Date(today.getFullYear(), today.getMonth() + availabilityMonthOffset + index, 1));
  const weekdayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const range = document.getElementById('availabilityRange');
  const prev = document.getElementById('availabilityPrev');
  if (range) range.textContent = `${months[0].toLocaleDateString('en-NZ', { month: 'short', year: 'numeric' })} – ${months.at(-1).toLocaleDateString('en-NZ', { month: 'short', year: 'numeric' })}`;
  if (prev) prev.disabled = availabilityMonthOffset === 0;
  calendar.innerHTML = months.map(month => {
    const firstWeekday = (month.getDay() + 6) % 7;
    const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const pads = Array.from({ length: firstWeekday }, () => '<span class="day pad" aria-hidden="true"></span>').join('');
    const days = Array.from({ length: daysInMonth }, (_, index) => {
      const date = new Date(month.getFullYear(), month.getMonth(), index + 1);
      const offset = Math.round((date - today) / 86400000);
      const status = offset < 0 ? 'past' : 'request';
      const label = status === 'past' ? 'Past' : 'Request date';
      const disabled = status === 'past' ? ' disabled' : '';
      return `<button class="day ${status}" type="button" data-date="${dateKey(date)}"${disabled} aria-label="${date.toLocaleDateString('en-NZ', { weekday: 'long', day: 'numeric', month: 'long' })}: ${label}"><span class="num">${date.getDate()}</span><span class="st">${label}</span></button>`;
    }).join('');
    return `<article class="month-calendar"><h3>${month.toLocaleDateString('en-NZ', { month: 'long', year: 'numeric' })}</h3><div class="cal-head">${weekdayNames.map(day => `<span>${day}</span>`).join('')}</div><div class="cal-grid">${pads}${days}</div></article>`;
  }).join('');
}

document.getElementById('availabilityCalendar').addEventListener('click', event => {
  const day = event.target.closest('button.day:not([disabled])');
  if (!day) return;
  const dateInput = document.querySelector('input[name="date"]');
  dateInput.value = day.dataset.date;
  updateReservationSummary();
  document.getElementById('book').scrollIntoView({ behavior: 'smooth', block: 'start' });
  dateInput.focus({ preventScroll: true });
});

renderCart();
renderAvailability();
document.getElementById('bookForm').addEventListener('submit', submitBooking);
document.querySelector('input[name="date"]').addEventListener('change', updateReservationSummary);
document.querySelector('input[name="nights"]').addEventListener('input', updateReservationSummary);
document.getElementById('availabilityPrev').addEventListener('click', () => {
  availabilityMonthOffset = Math.max(0, availabilityMonthOffset - MONTHS_PER_VIEW);
  renderAvailability();
});
document.getElementById('availabilityNext').addEventListener('click', () => {
  availabilityMonthOffset += MONTHS_PER_VIEW;
  renderAvailability();
});
updateReservationSummary();
document.getElementById('yr').textContent = new Date().getFullYear();
