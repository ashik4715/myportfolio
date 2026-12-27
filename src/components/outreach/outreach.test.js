import profile from '../../data/masterProfile.json';
import { SLOT, lintEmail, signature } from './emailLint';
import { SAMPLE } from './sampleData';
import { cvFileName, tailorProfile } from './tailor';

const [vision, security] = SAMPLE.professors;

test('publications follow the professor\'s topic', () => {
  expect(tailorProfile(profile, vision).publications[0].id).toBe('kinect-2019');
  expect(tailorProfile(profile, security).publications[0].id).toBe('network-2017');
});

test('tailoring only reorders, and drops unconfirmed jobs', () => {
  const cv = tailorProfile(profile, security);
  expect(new Set(cv.publications)).toEqual(new Set(profile.publications));
  expect(cv.experience.map((e) => e.company)).not.toContain('Indetechs');
});

test('file name uses the last name', () => {
  expect(cvFileName({ name: 'Anna Müller' })).toBe('CV_Ashikur_Rahman_Muller.pdf');
});

test('the slot blocks copying until it is replaced', () => {
  expect(lintEmail(`Hi\n${SLOT}`).blocked).toBe(true);
  expect(lintEmail('Hi\n[MANUAL_INSIGHT').blocked).toBe(true);
  expect(lintEmail('Hi\nTable 3 surprised me [1].').blocked).toBe(false);
});

test('clichés and GPA are flagged, the signature is clean', () => {
  expect(lintEmail('I am passionate. My CGPA is fine.').warnings).toHaveLength(2);
  expect(lintEmail(signature(profile)).warnings).toEqual([]);
});
