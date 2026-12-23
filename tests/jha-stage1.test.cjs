const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function loadStage1Context() {
  const ctx = {
    addEventListener: () => {},
    TextEncoder,
    window: {},
    document: {
      getElementById: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      body: { classList: { add: () => {}, remove: () => {} } },
    },
    escapeHtml: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    byId: () => null,
    persistAllStateImmediately: () => {},
    showToast: () => {},
    autoResizeTextarea: () => {},
    Math, Date, Array, Object, Set, Number, String, JSON,
  };
  ctx.window = ctx;
  const presetsCode = fs.readFileSync('src/presets.js', 'utf8');
  const mfCode = fs.readFileSync('src/meeting-form.js', 'utf8');
  const reportsCode = fs.readFileSync('src/reports.js', 'utf8');
  const meetingCode = fs.readFileSync('src/meeting.js', 'utf8');
  vm.runInNewContext(presetsCode + '\n' + mfCode + '\n' + reportsCode + '\n' + meetingCode + '\nthis.TRADE_CATEGORIES = TRADE_CATEGORIES; this.HAZARD_PRESETS = HAZARD_PRESETS; this.ENV_CHANGE_OPTIONS = ENV_CHANGE_OPTIONS;', ctx);
  ctx.persistAllStateImmediately = () => {};
  return ctx;
}

test('Stage 1 preserves all 6 trade categories and 23 presets with editable JHA defaults', () => {
  const ctx = loadStage1Context();
  assert.equal(ctx.TRADE_CATEGORIES.length, 6);
  assert.equal(ctx.HAZARD_PRESETS.length, 23);
  assert.equal(ctx.ENV_CHANGE_OPTIONS.length, 9);
  for (const preset of ctx.HAZARD_PRESETS) {
    const steps = ctx.getPresetJhaSteps(preset);
    assert.equal(steps.length, preset.hazards.length, `preset ${preset.id} step count matches hazards`);
    for (const st of steps) {
      assert.ok(st.defaultL >= 1 && st.defaultL <= 5);
      assert.ok(st.defaultS >= 1 && st.defaultS <= 5);
      assert.ok(st.step.length > 0);
    }
  }
});

test('Stage 1 JHA manual residual confirmation never auto-downgrades and allows L/S edits', () => {
  const ctx = loadStage1Context();
  const m = {
    docNo: 'TBM-20261223-TEST',
    selectedPresets: ['chiller-rigging'],
    hazards: [], measures: [], ppe: [], preChecks: [], notApplicable: [], photos: [], signatures: [],
  };
  ctx.currentMeeting = m;
  const initialSummary = ctx.summarizeJhaForMeeting(m);
  assert.equal(initialSummary.total, 4);
  assert.equal(initialSummary.pending, 4);
  assert.equal(initialSummary.confirmed, 0);

  ctx.updateJhaStepField('chiller-rigging_s1', 'l', 2);
  ctx.updateJhaStepField('chiller-rigging_s1', 's', 3);
  const stepsAfterLS = ctx.getActiveJhaStepsForMeeting(m);
  assert.equal(stepsAfterLS[0].score, 6);
  assert.equal(stepsAfterLS[0].residual, 'pending');

  ctx.updateJhaStepField('chiller-rigging_s1', 'residual', 'low');
  const afterConfirm = ctx.summarizeJhaForMeeting(m);
  assert.equal(afterConfirm.confirmed, 1);
  assert.equal(afterConfirm.pending, 3);
});

test('Stage 1 integrity code and A4 summary row react to envConfirmation/jhaAssessment while staying backward-compatible', () => {
  const ctx = loadStage1Context();
  const legacyMeeting = {
    docNo: 'TBM-20261223-OLD', projectName: '測試工程', location: 'A棟', date: '2026-12-23', time: '08:00', weather: '晴',
    contractor: '孟義工程', host: '詹沄叡', workSummary: '吊裝作業',
    selectedPresets: ['chiller-rigging'], hazards: ['吊掛墜落'], measures: ['設置警戒區'], ppe: ['安全帽'],
    preChecks: ['無飲酒/精神狀態良好'], notApplicable: [], notes: '', photos: [], signatures: [],
  };
  assert.equal(ctx.validMeeting(legacyMeeting), true);
  assert.equal(ctx.buildA4RiskEnvSummaryRowHtml(legacyMeeting), '');

  const hashBefore = ctx.computeMeetingIntegrityCode(legacyMeeting);
  const upgradedMeeting = {
    ...legacyMeeting,
    envConfirmation: { jhaRef: 'JHA-HVAC-003 Rev.03', status: 'changed', changes: ['其他廠商交叉施工'], extraHazard: '加強隔離警示帶' },
    jhaAssessment: { overrides: {}, residualMap: { 'chiller-rigging_s1': 'low' }, customSteps: [] },
  };
  const hashAfter = ctx.computeMeetingIntegrityCode(upgradedMeeting);
  assert.notEqual(hashBefore, hashAfter);
  const rowHtml = ctx.buildA4RiskEnvSummaryRowHtml(upgradedMeeting);
  assert.ok(rowHtml.includes('JHA-HVAC-003 Rev.03'));
  assert.ok(rowHtml.includes('其他廠商交叉施工'));
  assert.ok(rowHtml.includes('已確認 1/4 步'));
});
