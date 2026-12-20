const CART_KEY = 'partyTrailerEnquiryCart';
const INTEREST_KEY = 'partyTrailerInterestLog';
const GOOGLE_FORM_ENDPOINT = 'https://docs.google.com/forms/d/e/1FAIpQLSfhN4PeCR4r94XZnBOigMHZxcUjeXBGc3cXwDbDfSrFpn8CEg/formResponse';
const mobileCalendar = window.matchMedia('(max-width: 560px)');
const MAX_NIGHTS = 14;
let availabilityMonthOffset = 0;
const TRAILER_BASE = 'Alexandra';
const NIGHTLY_RATE = 200;
const DELIVERY_MIN = 45;
const DELIVERY_PER_KM = 5;
const ADDON_PRICES = new Map([...document.querySelectorAll('.add-on-btn')].map(el => [el.dataset.addon, Number(el.dataset.price)]));
const deliveryTown = document.getElementById('deliveryTown');
const deliveryOther = document.getElementById('deliveryOther');
let cartCache;
const dollars = n => 'NZ$' + n.toLocaleString('en-NZ');

function getQuote(start, end) {
  const nights = hireNights(start, end);
  const hire = start >= dateKey(hireToday()) && Number.isInteger(nights) && nights >= 1 && nights <= MAX_NIGHTS ? nights * NIGHTLY_RATE : null;
  const addons = readCart().reduce((sum, item) => sum + ADDON_PRICES.get(item.name), 0);
  const km = deliveryTown.selectedOptions[0]?.dataset.km;
  const delivery = km === undefined ? null : Math.max(DELIVERY_MIN, 5 * Math.ceil(Number(km) * DELIVERY_PER_KM / 5));
  return { nights, hire, addons, delivery, km, subtotal: hire === null ? null : hire + addons };
}

function renderQuote() {
  const q = getQuote(hireStart.value, hireEnd.value);
  document.getElementById('hirePriceLabel').textContent = q.hire === null ? 'Trailer · NZ$200/night'
    : 'Trailer · ' + q.nights + (q.nights === 1 ? ' night' : ' nights') + ' × NZ$200';
  document.getElementById('hirePrice').textContent = q.hire === null ? 'Choose dates' : dollars(q.hire);
  document.getElementById('addonPrice').textContent = dollars(q.addons);
  document.getElementById('deliveryPrice').textContent = q.delivery === null ? (deliveryTown.value ? 'Quote required' : 'Choose a town') : dollars(q.delivery);
  document.getElementById('totalLabel').textContent = q.delivery === null && q.subtotal !== null ? 'Subtotal before delivery' : 'Estimated total';
  document.getElementById('cartTotal').textContent = q.subtotal === null ? '—' : dollars(q.subtotal + (q.delivery ?? 0));
}

function updateDelivery() {
  const other = deliveryTown.value === 'other';
  document.getElementById('otherLocality').hidden = !other;
  deliveryOther.disabled = !other;
  deliveryOther.required = other;
  deliveryOther.setCustomValidity('');
  renderQuote();
}
deliveryTown.addEventListener('change', () => {
  updateDelivery();
  rememberHire();
});
deliveryOther.addEventListener('input', () => deliveryOther.setCustomValidity(''));

function readCart() {
  if (cartCache) return cartCache.slice();
  try {
    const raw = JSON.parse(localStorage.getItem(CART_KEY));
    const names = new Set((Array.isArray(raw) ? raw : []).map(item => item?.name).filter(name => ADDON_PRICES.has(name)));
    cartCache = [...names].map(name => ({name}));
  } catch { cartCache = []; }
  return cartCache.slice();
}

function saveCart(cart) {
  cartCache = cart.slice();
  try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch { /* Keep in-page cart working. */ }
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
    ? cart.map(item => `<li><span>${item.name.replaceAll("&", "&amp;")} · ${dollars(ADDON_PRICES.get(item.name))}</span><button type="button" class="remove-addon" data-addon="${item.name}">Remove</button></li>`).join('')
    : '<li>No add-ons selected yet.</li>';

  document.querySelectorAll('.add-on-btn').forEach(button => {
    const selected = cart.some(item => item.name === button.dataset.addon);
    button.textContent = selected ? 'Added to enquiry ✓' : 'Add to enquiry';
    button.classList.toggle('is-added', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  renderQuote();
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
  const pickup = new Date(`${data.endDate}T12:00:00`);
  const { nights, hire, addons, delivery, subtotal, km } = getQuote(data.date, data.endDate);
  if (hire === null || !deliveryTown.value) return;
  const locality = deliveryTown.value === 'other' ? deliveryOther.value.trim() : deliveryTown.value;
  if (!locality) {
    deliveryOther.setCustomValidity('Enter your event town or locality.');
    deliveryOther.reportValidity();
    return;
  }
  const estimate = delivery === null ? 'Subtotal ' + dollars(subtotal) + ' before delivery; address quote required'
    : 'Estimated total ' + dollars(subtotal + delivery) + '; delivery and collection ' + dollars(delivery) + ' (approx. ' + km + ' km one way)';
  const details = [
    'Event locality: ' + locality,
    'Website estimate: trailer ' + dollars(hire) + '; add-ons ' + dollars(addons) + '; ' + estimate + '. Confirm final price and availability before booking.',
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

// Calendar days belong to the hire location, even for travellers overseas.
const nzDay = new Intl.DateTimeFormat('en-NZ', {
  timeZone: 'Pacific/Auckland', year: 'numeric', month: 'numeric', day: 'numeric'
});
function hireToday() {
  const parts = Object.fromEntries(nzDay.formatToParts(new Date()).map(p => [p.type, p.value]));
  return new Date(+parts.year, +parts.month - 1, +parts.day, 12);
}

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatDate(date) {
  return date.toLocaleDateString('en-NZ', { day: 'numeric', month: 'long', year: 'numeric' });
}

const hireStart = document.getElementById('hireStart');
const hireEnd = document.getElementById('hireEnd');
const clearDates = document.getElementById('clearDates');
const calendar = document.getElementById('availabilityCalendar');

function hireNights(start, end) {
  return (Date.parse(end) - Date.parse(start)) / 86400000;
}

function addDays(key, days) {
  const date = new Date(`${key}T12:00:00`);
  date.setDate(date.getDate() + days);
  return dateKey(date);
}

function monthsPerView() {
  return mobileCalendar.matches ? 1 : 3;
}

// Keep only calendar keys and a dropdown value in this tab. Never store free text.
const hireKey = 'partyTrailerHireV1';
function validDay(key) {
  return typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) &&
    key >= dateKey(hireToday()) && addDays(key, 0) === key;
}

function rememberHire() {
  const start = hireStart.value;
  const end = hireEnd.value;
  const town = deliveryTown.value;
  const valid = validDay(start) && (!end || (validDay(end) && end > start && hireNights(start, end) <= MAX_NIGHTS));
  try {
    if (!valid && !town) sessionStorage.removeItem(hireKey);
    else sessionStorage.setItem(hireKey, JSON.stringify(valid ? { start, end, town } : { town }));
  } catch { /* Storage may be unavailable in private browsing. */ }
}

function restoreHire() {
  let saved;
  try { saved = JSON.parse(sessionStorage.getItem(hireKey)); } catch { return; }
  if (!saved) return;
  const { start, end, town } = saved;
  deliveryTown.value = [...deliveryTown.options].some(option => option.value === town) ? town : '';
  hireStart.value = '';
  hireEnd.value = '';
  if (!validDay(start) || (end !== '' && (!validDay(end) || end <= start || hireNights(start, end) > MAX_NIGHTS))) return;
  hireStart.value = start;
  hireEnd.value = end;
  const today = hireToday();
  const selected = new Date(start + 'T12:00:00');
  availabilityMonthOffset = (selected.getFullYear() - today.getFullYear()) * 12 + selected.getMonth() - today.getMonth();
}

function syncDates(message = '') {
  const start = hireStart.value;
  const end = hireEnd.value;
  const nights = hireNights(start, end);
  rememberHire();
  const minDate = dateKey(hireToday());
  hireStart.min = minDate;
  hireEnd.min = start && start >= minDate ? addDays(start, 1) : minDate;
  hireEnd.max = start && start >= minDate ? addDays(start, MAX_NIGHTS) : '';
  clearDates.hidden = !(start || end);
  const valid = start >= minDate && nights >= 1 && nights <= MAX_NIGHTS;
  const summary = valid
    ? `${formatDate(new Date(`${start}T12:00:00`))} to ${formatDate(new Date(`${end}T12:00:00`))} · ${nights} night${nights === 1 ? '' : 's'}`
    : '';
  document.getElementById('dateSelection').textContent = message || summary
    || (start ? 'Now choose your end date.' : 'Choose your start date.');
  document.getElementById('reservationTiming').textContent = summary || 'Choose start and end dates in Step 1.';
  renderQuote();
}

function paintDateRange() {
  const start = hireStart.value;
  const end = hireEnd.value;
  const nights = hireNights(start, end);
  const hasRange = start >= dateKey(hireToday()) && nights >= 1 && nights <= MAX_NIGHTS;
  for (const day of calendar.querySelectorAll('button.day:not([disabled])')) {
    const key = day.dataset.date;
    const selection = key === start ? 'start' : hasRange && key === end ? 'end'
      : hasRange && key > start && key < end ? 'between' : '';
    for (const state of ['start', 'end', 'between']) day.classList.toggle('range-' + state, selection === state);
    const label = { start: 'Start, drop-off', end: 'End, collection', between: 'In selected range' }[selection] || 'Requestable';
    day.setAttribute('aria-label', day.dataset.label + ': ' + label);
    day.setAttribute('aria-pressed', String(Boolean(selection)));
  }
}

function renderAvailability() {
  const today = hireToday();
  const todayKey = dateKey(today);
  const count = monthsPerView();
  const months = Array.from({ length: count }, (_, index) => new Date(today.getFullYear(), today.getMonth() + availabilityMonthOffset + index, 1));
  const weekdayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const captions = months.map(month => month.toLocaleDateString('en-NZ', { month: 'short', year: 'numeric' }));
  document.getElementById('availabilityRange').textContent = count === 1 ? captions[0] : `${captions[0]} – ${captions.at(-1)}`;
  const prev = document.getElementById('availabilityPrev');
  prev.disabled = availabilityMonthOffset === 0;
  prev.setAttribute('aria-label', count === 1 ? 'Show previous month' : 'Show previous three months');
  document.getElementById('availabilityNext').setAttribute('aria-label', count === 1 ? 'Show next month' : 'Show next three months');
  calendar.innerHTML = months.map(month => {
    const firstWeekday = (month.getDay() + 6) % 7;
    const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const pads = Array.from({ length: firstWeekday }, () => '<span class="day pad" aria-hidden="true"></span>').join('');
    const days = Array.from({ length: daysInMonth }, (_, index) => {
      const date = new Date(month.getFullYear(), month.getMonth(), index + 1);
      const key = dateKey(date);
      const past = key < todayKey;
      const label = formatDate(date);
      return `<button class="day ${past ? 'past' : 'request'}" type="button" data-date="${key}" data-label="${label}"${past ? ' disabled' : ''} aria-label="${label}${past ? ': Past' : ''}"><span class="num">${date.getDate()}</span></button>`;
    }).join('');
    return `<article class="month-calendar"><h3>${month.toLocaleDateString('en-NZ', { month: 'long', year: 'numeric' })}</h3><div class="cal-head">${weekdayNames.map(day => `<span>${day}</span>`).join('')}</div><div class="cal-grid">${pads}${days}</div></article>`;
  }).join('');
  paintDateRange();
}

calendar.addEventListener('click', event => {
  const day = event.target.closest('button.day:not([disabled])');
  if (!day) return;
  const key = day.dataset.date;
  const start = hireStart.value;
  let message = '';
  if (!start || hireEnd.value || key < start) {
    hireStart.value = key;
    hireEnd.value = '';
  } else if (hireNights(start, key) > MAX_NIGHTS || key === start) {
    message = 'Choose an end date 1 to 14 nights after your start.';
  } else {
    hireEnd.value = key;
  }
  syncDates(message);
  paintDateRange();
});

clearDates.addEventListener('click', () => {
  hireStart.value = '';
  hireEnd.value = '';
  syncDates();
  paintDateRange();
  hireStart.focus({ preventScroll: true });
});

for (const input of [hireStart, hireEnd]) {
  input.addEventListener('change', () => {
    const invalidRange = hireStart.value && hireEnd.value && (hireNights(hireStart.value, hireEnd.value) < 1 || hireNights(hireStart.value, hireEnd.value) > MAX_NIGHTS);
    syncDates(invalidRange ? 'Choose an end date 1 to 14 nights after your start.' : '');
    if (input.value && !input.validity.rangeUnderflow && !input.validity.rangeOverflow) {
      const today = hireToday();
      const selected = new Date(`${input.value}T12:00:00`);
      const offset = (selected.getFullYear() - today.getFullYear()) * 12 + selected.getMonth() - today.getMonth();
      if (offset < availabilityMonthOffset || offset >= availabilityMonthOffset + monthsPerView()) {
        availabilityMonthOffset = Math.max(0, offset);
      }
    }
    renderAvailability();
  });
}
mobileCalendar.addEventListener('change', renderAvailability);

document.getElementById('bookForm').addEventListener('reset', event => {
  queueMicrotask(() => {
    if (event.defaultPrevented) return;
    availabilityMonthOffset = 0;
    updateDelivery();
    syncDates();
    renderAvailability();
    renderCart();
  });
});

restoreHire();
renderCart();
updateDelivery();
syncDates();
renderAvailability();
document.getElementById('bookForm').addEventListener('submit', submitBooking);
document.getElementById('availabilityPrev').addEventListener('click', () => {
  availabilityMonthOffset = Math.max(0, availabilityMonthOffset - monthsPerView());
  renderAvailability();
});
document.getElementById('availabilityNext').addEventListener('click', () => {
  availabilityMonthOffset += monthsPerView();
  renderAvailability();
});
document.getElementById('yr').textContent = new Date().getFullYear();
