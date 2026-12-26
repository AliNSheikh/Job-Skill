import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSalary, scoreJob } from '../src/scoring.js';
import { classify, matchQuestions, pickOption } from '../src/matching.js';

test('parses AED monthly ranges', () => {
  const s = parseSalary('AED 4,000 - AED 6,000 a month');
  assert.equal(s.minAED, 4000);
  assert.equal(s.maxAED, 6000);
});

test('converts USD yearly to AED monthly', () => {
  const s = parseSalary('$36,000 per year');
  assert.equal(s.currency, 'USD');
  assert.equal(s.maxAED, Math.round(36000 / 12 * 3.67));
});

test('ignores placeholder salaries', () => {
  assert.equal(parseSalary('AED1.00 - AED10.00 per month'), null);
  assert.equal(parseSalary('Pay information not provided'), null);
});

const criteria = { fields: ['digital marketing', 'media buyer', 'social media'], minSalaryAED: 5000, locations: { uae: true, remoteAbroad: true } };
const profile = { skills: ['Meta Ads', 'Google Ads', 'Canva'], yearsExperience: 5 };

test('skips UAE jobs paying below the minimum', () => {
  const r = scoreJob({ title: 'Digital Marketing Executive', location: 'Sharjah', salary: 'AED 3,000 - 3,500 per month' }, criteria, profile);
  assert.equal(r.verdict, 'skip');
  assert.match(r.reasons[0], /below your 5000/);
});

test('approves a matching UAE job with undisclosed salary', () => {
  const r = scoreJob({ title: 'Media Buyer', location: 'Dubai', description: 'Run Meta Ads and Google Ads campaigns' }, criteria, profile);
  assert.equal(r.verdict, 'apply');
});

test('skips on-site jobs outside the UAE', () => {
  const r = scoreJob({ title: 'Social Media Specialist', location: 'London, UK' }, criteria, profile);
  assert.equal(r.verdict, 'skip');
});

test('keeps remote jobs abroad unless restricted to residents', () => {
  const ok = scoreJob({ title: 'Social Media Specialist', location: 'Remote', description: 'Work from anywhere' }, criteria, profile);
  assert.notEqual(ok.verdict, 'skip');
  const no = scoreJob({ title: 'Social Media Specialist', location: 'Remote', description: 'Must reside in the US' }, criteria, profile);
  assert.equal(no.verdict, 'skip');
});

test('flags AI-training gigs and fee scams', () => {
  assert.equal(scoreJob({ title: 'Social Media Expert', location: 'Remote', description: 'Review AI output for brand voice' }, criteria, profile).verdict, 'skip');
  assert.equal(scoreJob({ title: 'Media Buyer', location: 'Dubai', description: 'Candidates must pay a registration fee' }, criteria, profile).verdict, 'skip');
});

test('classifies common questions', () => {
  assert.equal(classify('What is your expected salary?').key, 'expected_salary');
  assert.equal(classify('Salary expectation (AED)').key, 'expected_salary');
  assert.equal(classify('What is your current salary & benefits?').key, 'current_salary');
  assert.equal(classify('What is your visa status?').key, 'visa_status');
  assert.equal(classify('Can you start immediately?').key, 'start_immediately');
  assert.equal(classify('Are you currently based in the UAE?').key, 'based_in_uae');
  assert.equal(classify('How many years of experience do you have?').key, 'years_total');
  assert.equal(classify('How many years of Real Estate experience do you currently have?').key, 'years_in:estate_real');
});

test('total years never answers a domain-specific years question', () => {
  const answers = [{ key: 'years_total', question: 'Years of experience', answer: '5' }];
  const { matched, unknown } = matchQuestions(['How many years of experience do you have in healthcare marketing?', 'Total years of experience?'], answers);
  assert.equal(matched.length, 1);
  assert.equal(matched[0].answer, '5');
  assert.equal(unknown.length, 1);
});

test('reworded questions reuse the saved answer', () => {
  const answers = [{ key: 'expected_salary', question: 'Expected salary', answer: '5500 AED per month' }];
  const { matched } = matchQuestions(['What are your salary expectations?', 'Desired monthly pay?'], answers);
  assert.equal(matched.length, 2);
});

test('picks yes/no and select options', () => {
  assert.equal(pickOption('Yes', ['Yes', 'No']), 'Yes');
  assert.equal(pickOption('No, 1 month notice', ['Yes', 'No']), 'No');
  assert.equal(pickOption('Native or bilingual', ['None', 'Conversational', 'Professional', 'Native or bilingual']), 'Native or bilingual');
});
