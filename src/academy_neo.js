// Hasta Academy — Emsculpt NEO Operator track (v1.0, December 2026).
// Sources: BTL Emsculpt NEO patient brochure (Emsculpt_Neo_BR_FAA_EN102), published clinical studies
// (Jacob 2021 Dermatol Surg; Samuels 2022 Plast Reconstr Surg; Duncan 2022; Palm 2023) and independent
// reviews (Swanson 2025 Aesthet Surg J Open Forum; Aesthetic Plast Surg 2024 systematic review).
// Device settings, applicator fitting, cleaning and daily checks follow BTL's operator manual and BTL
// application training, which every operator must complete first. This track adds Hasta's clinical governance.

export const NEO_AREAS = {
  science: 'How Emsculpt NEO works and what the evidence shows',
  select: 'Patient selection, contraindications and consent',
  protocol: 'Treatment areas, courses and combining care',
  operate: 'Running a treatment safely',
  adverse: 'Side effects, adverse events and escalation',
  claims: 'Honest claims, consent for photos and records',
};
export const NEO_BLUEPRINT = { science: 5, select: 8, protocol: 5, operate: 6, adverse: 4, claims: 2 }; // 30 questions

export const NEO_CHECKLIST = [
  ['consult', 'Confirms a doctor has assessed the patient for Emsculpt NEO and the treatment plan (areas, number of sessions) is recorded', true],
  ['screen', 'Repeats the contraindication check before this session: implants, pregnancy or possible pregnancy, menstruation for abdominal or pelvic areas, fever, illness, new medicines or surgery', true],
  ['consent', 'Checks signed treatment consent, and separate photo consent before any photos are taken', false],
  ['metal', 'Has the patient remove all metal and electronics (phone, keys, cards, jewellery, belts, piercings, watches) and keeps own phone and cards away from the applicator', true],
  ['inspect', 'Inspects the device, applicators, cables and belts and completes BTL’s start-of-day checks', false],
  ['skin', 'Checks the skin in the area is intact; does not treat over wounds, rashes, recent surgical scars or metal implants', true],
  ['measure', 'Takes baseline measurements (and photos with consent) as set out in the treatment plan', false],
  ['position', 'Positions the patient and applicator for the planned area and secures it as BTL’s manual specifies', false],
  ['explain', 'Explains what the patient will feel (strong muscle contractions, warmth) and how to tell the operator to pause', false],
  ['intensity', 'Raises intensity step by step on the patient’s feedback; never pushes through pain or excessive heat', true],
  ['monitor', 'Stays with the patient throughout, checks comfort and heat regularly, and adjusts or pauses as needed', true],
  ['stop', 'Demonstrates how to stop the treatment at once and responds correctly to a simulated burn, pain or fainting', true],
  ['after', 'Checks the skin after treatment, gives aftercare advice (water, normal activity, possible muscle soreness) and books the next session as planned', false],
  ['clean', 'Cleans the applicators and stores accessories as BTL specifies', false],
  ['notes', 'Records the area, settings, patient feedback and any incident in the clinic app', false],
  ['conduct', 'Maintains privacy, dignity and a chaperone where the patient wants one or the area needs it', false],
];

export const NEO_MODULES = [
  { no: 1, title: 'How Emsculpt NEO works', hours: '2', assessed: 'Theory test',
    content: 'HIFEM+ (high-intensity focused electromagnetic field) makes muscles contract far harder than in exercise (supramaximal contractions); synchronised radiofrequency (RF) heats fat to levels that damage fat cells within about 4 minutes while warming muscle by several degrees, like a warm-up; damaged fat cells are cleared over the following weeks and muscle fibres adapt and grow. Evidence: BTL-sponsored MRI studies report on average 30% less fat and 25% more muscle in the treated area at 3 months; independent reviews note small, manufacturer-linked studies with modest measured changes. Not a weight-loss treatment.' },
  { no: 2, title: 'Patient selection, contraindications and consent', hours: '3', assessed: 'Theory + practical',
    content: 'Good candidates: adults with localised fat or weak muscle tone who want body shaping, BMI up to 35 (per BTL). Contraindications: pacemaker, defibrillator, neurostimulator, drug pump or any electronic implant; metal implants in or near the area (including copper IUD for abdominal treatment); pregnancy, post-partum period and breastfeeding; menstruation for abdominal or pelvic areas; malignant tumour; epilepsy; heart disorders; pulmonary insufficiency; bleeding disorders; fever or acute illness; Graves’ disease; recent surgery, injured muscles or broken skin in the area. Doctor assessment before the first session; written consent; separate photo consent; refer when unsure.' },
  { no: 3, title: 'Treatment areas, courses and combining care', hours: '2', assessed: 'Theory + case study',
    content: 'Areas: abdomen, buttocks, inner, outer, front and back thighs, biceps, triceps and calves. Standard course (BTL): four 30-minute sessions about a week apart; the doctor sets the plan. Results are usually seen 2–4 weeks after the last session and keep improving for several weeks. Baseline and follow-up measurements and photos (with consent). Combining with Hasta EMS programmes, diet guidance and exercise for overall goals; realistic expectations.' },
  { no: 4, title: 'Device operation (BTL application training)', hours: 'Per BTL (min. 4)', assessed: 'Practical',
    content: 'BTL application training is required before this module is signed off. Start-of-day checks; applicator types and fitting; belts and positioning per BTL manual; treatment programmes and intensity; removing metal and electronics; staff with a pacemaker or other implant must not operate the device or stand close to an active applicator; cleaning and storage; fault reporting to BTL service.' },
  { no: 5, title: 'Running a treatment session', hours: '3', assessed: 'Practical + supervised sessions',
    content: 'Pre-session re-check, positioning, explaining sensations, raising intensity on feedback, staying with the patient and checking heat and comfort, pausing or stopping, post-treatment skin check, aftercare (water, normal activity, muscle soreness for a day or two), records in the clinic app, booking the next session.' },
  { no: 6, title: 'Side effects, adverse events and escalation', hours: '2', assessed: 'Theory + scenario',
    content: 'Expected: muscle soreness, warmth, temporary redness. Uncommon: blistering or burns from RF, excessive pain, swelling, fainting. Action: stop at once, cool the skin, doctor review the same day, record an incident, follow up. Device fault: stop, take the device out of use, call BTL service. Emergencies: call for the doctor, 112 when needed, basic life support.' },
  { no: 7, title: 'Honest claims, photos and records', hours: '1', assessed: 'Theory',
    content: 'No weight-loss or obesity-cure claims (obesity is listed in the Drugs and Magic Remedies Act schedule), no guarantees, no invented results; quote study averages with “results vary”; BTL trademarks used as BTL requires; prices given after consultation; before-and-after photos only of Hasta patients with separate written consent; records and data protection.' },
];

// [area, question, options, correct index]
export const NEO_Q = [
  ['science', 'What two energies does Emsculpt NEO deliver at the same time?', ['Synchronised radiofrequency (RF) and HIFEM+ electromagnetic energy', 'Cold (cryolipolysis) and ultrasound', 'Laser and vacuum suction', 'Electrical current through wet electrodes'], 0],
  ['science', 'What does the radiofrequency (RF) part of the treatment do?', ['Heats fat to levels that damage fat cells and warms the muscle', 'Freezes the fat cells', 'Makes the muscles contract', 'Cools the skin during treatment'], 0],
  ['science', 'What does HIFEM+ do?', ['Causes muscle contractions far stronger than in normal exercise', 'Heats the skin surface to tighten it', 'Drains water from the body', 'Breaks down fat by suction'], 0],
  ['science', 'According to BTL, how quickly does the fat in the treated area reach temperatures that damage fat cells?', ['In under about 4 minutes', 'Only after 30 minutes', 'Only after the fourth session', 'It never heats fat'], 0],
  ['science', 'How are the damaged fat cells removed?', ['They are cleared by the body gradually over the following weeks', 'They are sucked out at the end of the session', 'They leave in sweat during the session', 'They turn into muscle'], 0],
  ['science', 'BTL’s clinical studies report which average results in the treated area?', ['About 30% less fat and 25% more muscle, measured at around 3 months', '10 kg weight loss after one session', '100% fat removal', 'No measurable change for 6 months'], 0],
  ['science', 'What should staff tell patients about the evidence?', ['Studies are small and mostly manufacturer-funded; averages are reported and individual results vary', 'Results are guaranteed for every patient', 'The treatment is proven to cure obesity', 'There are no studies at all'], 0],
  ['select', 'Which patient must NOT be treated with Emsculpt NEO?', ['A patient with a cardiac pacemaker', 'A healthy 35-year-old with stubborn belly fat', 'A patient who exercises regularly', 'A patient with a BMI of 27'], 0],
  ['select', 'A patient has a copper IUD and wants abdominal treatment. What should happen?', ['Do not treat the abdomen; refer to the doctor, as metal near the area is a contraindication', 'Treat at full intensity', 'Treat but shorten the session', 'Ask the patient to hold the applicator'], 0],
  ['select', 'Which of these is a contraindication?', ['Pregnancy or breastfeeding', 'Wearing gym clothes', 'Having eaten a light meal', 'Being over 40'], 0],
  ['select', 'A patient is on her period and booked for an abdominal session. What is the right action?', ['Reschedule the abdominal session; menstruation is a contraindication for abdominal or pelvic areas', 'Treat as normal', 'Treat at double intensity', 'Treat the abdomen without RF'], 0],
  ['select', 'Up to what BMI does BTL state patients can be treated?', ['BMI 35', 'BMI 50', 'BMI 20 only', 'There is no limit at all'], 0],
  ['select', 'Who decides if a patient is suitable before the first session?', ['A Hasta doctor, after a consultation and screening', 'The front desk', 'The patient alone', 'The sales team'], 0],
  ['select', 'A patient has a metal plate in the thigh from an old fracture and wants thigh treatment. What should happen?', ['Do not treat that area; refer to the doctor', 'Treat with the plate area covered by a towel', 'Treat at low intensity', 'Ask the patient to sign a waiver and treat'], 0],
  ['select', 'Which condition is a contraindication?', ['Active malignant tumour', 'Mild seasonal allergy', 'Short-sightedness', 'A healed tattoo away from the area'], 0],
  ['select', 'When must the contraindication check be repeated?', ['Before every session', 'Only at the first session', 'Once a year', 'Only if the patient complains'], 0],
  ['select', 'A patient has fever on the day of the session. What should you do?', ['Postpone the session', 'Treat to help them sweat it out', 'Treat at lower intensity', 'Treat only the arms'], 0],
  ['select', 'What consent is needed before taking progress photos?', ['Separate written photo consent, in addition to treatment consent', 'Verbal consent is enough', 'No consent is needed in a clinic', 'Consent from the front desk'], 0],
  ['protocol', 'Which areas can Emsculpt NEO treat according to BTL?', ['Abdomen, buttocks, thighs (inner, outer, front, back), biceps, triceps and calves', 'Face and neck only', 'Chest and back only', 'Feet and hands'], 0],
  ['protocol', 'What is BTL’s recommended standard course?', ['Four 30-minute sessions about a week apart', 'One 2-hour session', 'Daily sessions for a month', 'Two 10-minute sessions'], 0],
  ['protocol', 'How long is a standard Emsculpt NEO session?', ['About 30 minutes', 'About 5 minutes', 'About 2 hours', 'Overnight'], 0],
  ['protocol', 'When do patients usually see results?', ['Typically 2–4 weeks after the last session, improving for several weeks after', 'Immediately after the first session, fully', 'Only after a year', 'Never'], 0],
  ['protocol', 'Why take baseline measurements and photos (with consent)?', ['To compare honestly at follow-up and adjust the plan', 'For social media without asking', 'Because BTL requires a fee', 'They are not needed'], 0],
  ['protocol', 'A patient wants to lose 15 kg. What is the right advice?', ['Emsculpt NEO is for body shaping, not weight loss; refer to the weight management or EMS programme with diet, with NEO for target areas if suitable', 'Book 15 Emsculpt NEO sessions', 'Promise 1 kg per session', 'Treat only the face'], 0],
  ['protocol', 'Who sets the number of sessions and areas in the treatment plan?', ['The doctor, with the patient', 'The operator on the day', 'The front desk', 'The device decides automatically'], 0],
  ['operate', 'What must be completed before a staff member can operate Emsculpt NEO at Hasta?', ['BTL application training plus the Hasta Emsculpt NEO Operator track', 'Watching one video', 'Nothing, it is automatic', 'Only the front-desk induction'], 0],
  ['operate', 'Before starting, what must the patient remove from near the treatment area?', ['All metal and electronics: phone, keys, cards, jewellery, belts, piercings, watches', 'Only shoes', 'Nothing', 'Only glasses'], 0],
  ['operate', 'A staff member has a pacemaker. What is the rule?', ['They must not operate the device or stand close to an active applicator', 'They can operate it with gloves', 'They can operate it at low intensity', 'It makes no difference'], 0],
  ['operate', 'How should intensity be set?', ['Raised step by step on the patient’s feedback, never through pain or excessive heat', 'Set to maximum from the start', 'Set by the patient alone without supervision', 'Kept at the lowest level always'], 0],
  ['operate', 'During the session the operator should:', ['Stay with the patient and check comfort and heat regularly', 'Leave the room for 30 minutes', 'Take other patients at the same time', 'Switch off the lights and leave'], 0],
  ['operate', 'Where do device settings, applicator fitting and cleaning steps come from?', ['BTL’s operator manual and BTL application training', 'Any online video', 'The patient’s preference', 'Guesswork'], 0],
  ['operate', 'What aftercare advice is given?', ['Drink water, carry on normal activity, and expect possible muscle soreness for a day or two', 'Stay in bed for a week', 'Avoid water for 24 hours', 'Take antibiotics'], 0],
  ['operate', 'What must be recorded after each session?', ['Area, settings, patient feedback and any incident, in the clinic app', 'Nothing', 'Only the payment', 'Only the patient’s name on paper'], 0],
  ['adverse', 'Which effects are expected and usually short-lived?', ['Muscle soreness, warmth and temporary redness', 'Permanent numbness', 'Fractures', 'Hair loss'], 0],
  ['adverse', 'The patient says the heat is burning. What do you do first?', ['Stop or pause the treatment at once and check the skin', 'Increase intensity to finish faster', 'Ignore it, it is normal', 'Tell them to hold their breath'], 0],
  ['adverse', 'A blister appears after treatment. What is the right response?', ['Cool the skin, doctor review the same day, record an incident and follow up', 'Pop it and continue', 'Do nothing', 'Book another session on the same area tomorrow'], 0],
  ['adverse', 'The device shows a fault mid-session. What should you do?', ['Stop, take the device out of use, inform the doctor and call BTL service', 'Restart repeatedly until it works', 'Open the device and repair it', 'Continue the session'], 0],
  ['adverse', 'A patient faints during treatment. What is the first step?', ['Stop the treatment, call the doctor, lay the patient flat and follow first aid; call 112 if needed', 'Increase intensity to wake them', 'Leave them to rest alone', 'Finish the session first'], 0],
  ['claims', 'Which advert wording is acceptable?', ['“Non-invasive body shaping that targets fat and builds muscle in the treated area. Results vary.”', '“Cure obesity in four sessions”', '“Guaranteed 10 kg loss”', '“Better than surgery for everyone”'], 0],
  ['claims', 'Can Hasta use BTL’s before-and-after photos as Hasta patient results?', ['No; only Hasta patients’ photos with separate written consent can be shown as Hasta results', 'Yes, always', 'Yes, if cropped', 'Yes, if the faces are blurred'], 0],
  ['claims', 'Why must Hasta not advertise Emsculpt NEO as an obesity treatment?', ['Obesity is in the Drugs and Magic Remedies Act schedule, and the claim would also be misleading', 'Because BTL does not allow advertising', 'Because it is too cheap', 'There is no reason'], 0],
  ['claims', 'When are prices given to patients?', ['After the consultation, in writing', 'Only on social media', 'Never', 'Before any consultation, by guess'], 0],
];
