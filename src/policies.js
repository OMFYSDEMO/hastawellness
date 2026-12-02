// Policy pages needed for online payments (Razorpay checks these): terms, refunds, delivery, contact.
import { chrome, htmlResponse } from './careers.js';

const BIZ = { legal: 'HASWEL CARE Private Limited', trade: 'Hasta Wellness', gstin: '32AAHCH7753F1ZL',
  address: '1st floor, Anjali Arcade, near Nippon Toyota, Technopark Phase 3 Service Road, Kazhakkoottam, Thiruvananthapuram, Kerala 695582, India',
  phone: '+91 97784 58883', tel: '+919778458883', email: 'hello@hastawellnessclinic.com' };
const UPDATED = '2 December 2026';

const page = (title, lead, sections) => `<div class="wrap" style="max-width:860px"><p class="crumbs"><a href="/">Home</a> / ${title}</p>
<div class="eyebrow">HASTA WELLNESS · ${title.toUpperCase()}</div><h1>${title}</h1><p style="color:var(--muted)">${lead}</p><p class="small" style="color:var(--muted)">Last updated ${UPDATED}.</p>
${sections.map(([h2, html]) => `<h2 style="font-size:24px;margin:34px 0 10px">${h2}</h2>${html}`).join('')}
<p style="margin-top:36px;color:var(--muted)">${BIZ.trade} is operated by ${BIZ.legal}, ${BIZ.address}. Phone <a href="tel:${BIZ.tel}">${BIZ.phone}</a> · <a href="mailto:${BIZ.email}">${BIZ.email}</a>.</p></div>`;
const ul = a => `<ul>${a.map(x => `<li>${x}</li>`).join('')}</ul>`;

const PAGES = {
  '/terms/': ['Terms and conditions', 'These terms apply when you book or buy from Hasta Wellness on hastawellnessclinic.com, including payments made online.', [
    ['Who we are', `<p>${BIZ.trade} is a dental, skin, hair and wellness clinic in Kazhakkoottam, Thiruvananthapuram, operated by ${BIZ.legal} (GSTIN ${BIZ.gstin}).</p>`],
    ['Prices and payment', ul(['Prices on the website are in Indian rupees and include GST where it applies.', 'Online payments are processed securely by Razorpay (UPI, cards, net banking, wallets). We never see or store your full card details.', 'An order is confirmed once the payment succeeds. You receive an order number on screen and, if you give an email, a receipt from Razorpay.', 'We issue a GST invoice or bill of supply at the clinic for every paid order.'])],
    ['Treatments, packages and health checks', ul(['Every treatment is subject to a consultation. If our doctor decides a treatment is not suitable or safe for you, we will not perform it and we refund it in full.', 'Our team calls you to fix the appointment date and time. Please arrive on time and follow any preparation advice (for example, fasting before blood tests).', 'Results vary from person to person. We do not promise a particular outcome.', 'Information on this website is general and is not a substitute for medical advice.'])],
    ['Products', ul(['Products are for personal use. Quantities may be limited.', 'Orders are collected from the clinic (see the <a href="/delivery-policy/">delivery policy</a>).', 'Follow the label and your clinician\'s advice. Stop use and contact us if you have a reaction.'])],
    ['Cancellations and refunds', `<p>See the <a href="/refund-policy/">cancellation and refund policy</a>.</p>`],
    ['Your information', `<p>We use your details only to handle your order and care. See the <a href="/privacy/">privacy notice</a>.</p>`],
    ['Law', '<p>These terms are governed by the laws of India. Courts in Thiruvananthapuram, Kerala have jurisdiction.</p>'],
  ]],
  '/refund-policy/': ['Cancellation and refund policy', 'How cancellations and refunds work for treatments, packages, health checks and products bought online or at the clinic.', [
    ['Treatments and health checks', ul(['<b>Cancel before your appointment:</b> full refund if you tell us at least 24 hours before the appointment, or before any appointment has been fixed.', '<b>Within 24 hours or a missed appointment:</b> we will reschedule once at no charge. After that, the booking may be treated as used.', '<b>Not suitable:</b> if our doctor decides a treatment is not suitable for you, you get a full refund.', '<b>Health checks:</b> full refund if cancelled before your sample is collected. Once the sample is collected, the test cannot be refunded.'])],
    ['Packages (more than one session)', ul(['Unused packages can be cancelled for a full refund.', 'If some sessions have been used, we refund the unused sessions after deducting the sessions taken at the standard single-session price.', 'Packages are personal and cannot be transferred unless the clinic agrees.'])],
    ['Products', ul(['Unopened products in original condition can be returned within 7 days of collection for a refund or exchange.', 'For hygiene reasons, opened skincare, haircare, oral care and nutrition products cannot be returned unless they are damaged, defective or not what you ordered.', 'If we cannot supply a product you paid for, we refund it in full.'])],
    ['How to cancel', `<p>Call or WhatsApp <a href="tel:${BIZ.tel}">${BIZ.phone}</a> or email <a href="mailto:${BIZ.email}">${BIZ.email}</a> with your order number (it starts with HWO-).</p>`],
    ['When you get your money', ul(['Approved refunds are started within 2 working days and go back to the original payment method through Razorpay.', 'Banks usually take 5–7 working days to show the refund in your account.', 'Payments made at the clinic in cash are refunded by bank transfer or UPI.'])],
  ]],
  '/delivery-policy/': ['Delivery and collection policy', 'How you receive products and services bought online from Hasta Wellness.', [
    ['Products: collect at the clinic', ul(['We do not ship products by courier at present. Products are collected from the clinic in Kazhakkoottam.', 'We message you when your order is ready, usually the same or next working day.', 'Please bring your order number or the mobile number used for the order. We keep orders for 30 days. If you cannot collect within 30 days, contact us for a refund.', 'Local delivery in Thiruvananthapuram may be possible on request. Any charge is agreed with you before dispatch.'])],
    ['Treatments, packages and health checks', ul(['These are provided at the clinic by appointment. Our team calls you within working hours after payment to fix a date.', 'Opening hours: Monday to Saturday 10 am – 8:30 pm, Sunday 10 am – 4 pm.'])],
    ['Questions', `<p>Call or WhatsApp <a href="tel:${BIZ.tel}">${BIZ.phone}</a>.</p>`],
  ]],
  '/contact/': ['Contact us', 'Reach Hasta Wellness for appointments, orders, refunds or anything else.', [
    ['Clinic', `<p><b>${BIZ.trade}</b><br>${BIZ.address}</p><p>Phone / WhatsApp: <a href="tel:${BIZ.tel}">${BIZ.phone}</a><br>Email: <a href="mailto:${BIZ.email}">${BIZ.email}</a></p><p><a class="btn" href="https://www.google.com/maps/search/?api=1&query=Hasta+Wellness+Kazhakkoottam&query_place_id=ChIJV35GOoy_BTsRdp8qjG9s-u8" target="_blank" rel="noopener">Get directions <span>↗</span></a></p>`],
    ['Opening hours', '<p>Monday – Saturday: 10 am – 8:30 pm<br>Sunday: 10 am – 4 pm</p>'],
    ['Business details', `<p>Legal name: ${BIZ.legal}<br>Trade name: ${BIZ.trade}<br>GSTIN: ${BIZ.gstin}</p>`],
    ['Online orders', '<p>For an online order, quote your order number (starts with HWO-). See also the <a href="/refund-policy/">refund policy</a> and <a href="/delivery-policy/">delivery policy</a>.</p>'],
  ]],
};
export const POLICY_PATHS = Object.keys(PAGES);
export function policyPage(url, path) {
  const p = PAGES[path];
  if (!p) return null;
  const [title, lead, sections] = p;
  return htmlResponse(url, chrome(url.origin, `${title} | Hasta Wellness, Kazhakkoottam`, lead, path, page(title, lead, sections), [], { fine: 'Payments by Razorpay', bar: '<a class="primary" href="/shop/">Shop online ↗</a>' }));
}
