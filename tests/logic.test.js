// Draai: node tests/logic.test.js  (test de pure logica uit Code.gs)
const fs = require('fs'), assert = require('assert');
const src = fs.readFileSync(__dirname + '/../Code.gs', 'utf8');
global.Logger = { log() {} };
const ctx = new Function(src + '; return {auditItems_, breakMinutes_, COLUMNS, getAccounts_, buildHubMail_, backfillPeriods_, periodRange_, weekRow_, totalRow_, mergeWeeks_};')();
const base = { begDate: '2026-10-10', endDate: '2026-10-10', begBreak: '00:00:00', endBreak: '00:00:00',
  leaveReasonId: '0', productiveTime: 'true', isFreeDay: 'false', approvedLeave: 'false' };
const it = (o) => Object.assign({}, base, o);
const r = ctx.auditItems_([
  it({ badgeNo: 'SHORT', begTime: '07:33:00', endTime: '13:06:00' }),
  it({ badgeNo: 'EXACT6', begTime: '08:00:00', endTime: '14:00:00' }),
  it({ badgeNo: 'LONG', begTime: '07:00:00', endTime: '16:00:00' }),
  it({ badgeNo: 'BREAK', begTime: '07:00:00', endTime: '16:00:00', begBreak: '12:00:00', endBreak: '12:30:00' }),
  it({ badgeNo: 'BREAK4', begTime: '07:00:00', endTime: '16:00:00', begBreak4: '12:00:00', endBreak4: '12:15:00' }),
  it({ badgeNo: 'B15', begTime: '07:00:00', endTime: '16:00:00', begBreak: '12:00:00', endBreak: '12:15:00' }),
  it({ badgeNo: 'LEAVE', begTime: '07:00:00', endTime: '16:00:00', leaveReasonId: '12' }),
  it({ badgeNo: 'NIGHT', begTime: '22:00:00', endDate: '2026-10-11', endTime: '06:30:00' }),
], 6, 15);
const by = k => r.rows.filter(x => x.issue === k).map(x => x.badgeNo).sort();
assert.deepStrictEqual(by('missing_break'), ['EXACT6', 'LONG', 'NIGHT']);
assert.deepStrictEqual(by('break_not_expected'), ['BREAK']); // B15 / BREAK4 = 15 min, SHORT = no break but < 6h
assert.strictEqual(r.skipped, 1); assert.strictEqual(r.total, 8);
assert.strictEqual(r.missing, 3); assert.strictEqual(r.other, 1);
console.log('ok', r.rows.map(x => x.badgeNo + ':' + x.issue).join(' '));
console.log(ctx.COLUMNS.join(';'));

const props = v => ({ getProperties: () => v });
assert.deepStrictEqual(ctx.getAccounts_(props({ QUINYX_API_KEY_Gent: ' b ', QUINYX_API_KEY_Antwerpen: 'a', QUINYX_API_KEY_Namur: ' ', OTHER: 'x' })),
  [{ label: 'Antwerpen', key: 'a' }, { label: 'Gent', key: 'b' }]);
assert.throws(() => ctx.getAccounts_(props({})));
console.log('accounts ok');

// ---- break on another shift of the same person that day counts (the example from the schedule) ----
const sh = (o) => Object.assign({}, base, o);
const split = ctx.auditItems_([
  sh({ persId: '1', badgeNo: 'P1', begTime: '09:00:00', endTime: '10:26:00' }),                                   // parking guide
  sh({ persId: '1', badgeNo: 'P1', begTime: '10:26:00', endTime: '17:13:00' }),                                   // route 6.78h, no own break
  sh({ persId: '1', badgeNo: 'P1', begTime: '17:13:00', endTime: '19:20:00', begBreak: '17:30:00', endBreak: '17:45:00' }), // damage check with the 15 min break
  sh({ persId: '2', badgeNo: 'P2', begTime: '10:26:00', endTime: '17:13:00' }),                                   // other person: no break at all
  sh({ persId: '3', badgeNo: 'P3', begTime: '10:00:00', endTime: '17:00:00' }),                                   // break only on the NEXT day
  sh({ persId: '3', badgeNo: 'P3', begDate: '2026-10-11', endDate: '2026-10-11', begTime: '10:00:00', endTime: '12:00:00', begBreak: '11:00:00', endBreak: '11:15:00' }),
  sh({ begTime: '10:00:00', endTime: '17:00:00' }),                                                               // no person id ...
  sh({ begTime: '10:00:00', endTime: '12:00:00', begBreak: '11:00:00', endBreak: '11:15:00' }),                   // ... never merged with another unidentified shift
], 6, 15);
assert.deepStrictEqual(split.rows.filter(r => r.issue === 'missing_break').map(r => r.badgeNo || 'none').sort(), ['P2', 'P3', 'none']);
assert.strictEqual(split.rows.filter(r => r.badgeNo === 'P1').length, 0); // route is no longer flagged
assert.strictEqual(split.missing, 3);
// a break of 30 on the day's other shift is still reported blue on that shift
const blue = ctx.auditItems_([
  sh({ persId: '1', badgeNo: 'P1', begTime: '09:00:00', endTime: '15:30:00' }),
  sh({ persId: '1', badgeNo: 'P1', begTime: '15:30:00', endTime: '17:00:00', begBreak: '16:00:00', endBreak: '16:30:00' }),
], 6, 15);
assert.deepStrictEqual(blue.rows.map(r => r.issue), ['break_not_expected']);
console.log('split-shift ok');

// ---- period: 7 days Friday-Thursday, ending on the most recent Thursday before today ----
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const per = (y, m, d) => { const r = ctx.periodRange_(new Date(y, m - 1, d)); return ymd(r.from) + '..' + ymd(r.to); };
assert.strictEqual(per(2026, 11, 13), '2026-11-06..2026-11-12'); // Friday-morning run: 6 t/m 12 nov (as agreed)
assert.strictEqual(per(2026, 11, 14), '2026-11-06..2026-11-12'); // Saturday: same week
assert.strictEqual(per(2026, 11, 12), '2026-10-30..2026-11-05'); // Thursday: today is not included yet
assert.strictEqual(per(2026, 11, 20), '2026-11-13..2026-11-19'); // next Friday: starts the day after, no overlap, no gap
assert.strictEqual(per(2027, 1, 1), '2026-12-25..2026-12-31');   // year boundary

// ---- trend rows ----
const w1 = ctx.weekRow_('2026-11-05', '2026-11-11', 200, 20);
assert.deepStrictEqual(w1, { week_from: '2026-11-05', week_to: '2026-11-11', shifts_checked: 200, missing_break: 20 });
const tot = ctx.totalRow_([w1, ctx.weekRow_('2026-11-05', '2026-11-11', 100, 5)]);
assert.deepStrictEqual([tot.shifts_checked, tot.missing_break, tot.hubs_included], [300, 25, 2]);
const w2 = ctx.weekRow_('2026-11-12', '2026-11-18', 100, 4);
const merged = ctx.mergeWeeks_([w2, w1], [ctx.weekRow_('2026-11-05', '2026-11-11', 200, 10)]); // rerun of week 1
assert.deepStrictEqual(merged.map(r => r.week_from + ':' + r.missing_break), ['2026-11-05:10', '2026-11-12:4']);
// overlapping period (e.g. an old test row Thu-Wed vs. new Sat-Fri week) is replaced, not duplicated
const ov = ctx.mergeWeeks_([w1], [ctx.weekRow_('2026-10-31', '2026-11-06', 50, 7)]);
assert.deepStrictEqual(ov.map(r => r.week_from + '..' + r.week_to), ['2026-10-31..2026-11-06']);
// adjacent weeks do not overlap
assert.strictEqual(ctx.mergeWeeks_([ctx.weekRow_('2026-10-24', '2026-10-30', 1, 1)], [ctx.weekRow_('2026-10-31', '2026-11-06', 1, 1)]).length, 2);
console.log('trend ok');

// ---- backfill periods: go-live Thu 1 Oct 2026, then the same Friday-Thursday weeks as the weekly run ----
const bp = ctx.backfillPeriods_('2026-10-01', '2026-11-13'); // run on Friday 13 Nov
assert.deepStrictEqual(bp.map(p => p.from + '..' + p.to), [
  '2026-10-01..2026-10-01', '2026-10-02..2026-10-08', '2026-10-09..2026-10-15', '2026-10-16..2026-10-22',
  '2026-10-23..2026-10-29', '2026-10-30..2026-11-05', '2026-11-06..2026-11-12']);
assert.strictEqual(ctx.backfillPeriods_('2026-10-01', '2026-11-12').length, 6); // Thursday: week 6-12 Nov not finished
assert.strictEqual(ctx.backfillPeriods_('2026-10-01', '2026-10-01').length, 0); // go-live day itself is not over yet
// the backfill and the weekly run agree on the latest week, and the next weekly run continues right after it
assert.strictEqual(per(2026, 11, 13), bp[bp.length - 1].from + '..' + bp[bp.length - 1].to);
const lastTo = bp[bp.length - 1].to;
assert.strictEqual(per(2026, 11, 20).split('..')[0], ymd(new Date(Date.parse(lastTo + 'T00:00:00Z') + 86400000 + 12 * 3600000)));
console.log('backfill ok');

// ---- manager mail ----
const cur = ctx.weekRow_('2026-11-06', '2026-11-12', 120, 3);
const hist = [ctx.weekRow_('2026-10-30', '2026-11-05', 110, 5), ctx.weekRow_('2026-11-06', '2026-11-12', 120, 3)]; // already contains current
const miss = [{ badgeNo: 'B<1>', start: '2026-11-07 08:00', end: '2026-11-07 15:00', gross_hours: 7, categoryName: 'Route (Electric)' }];
const m = ctx.buildHubMail_('Brussel', cur, hist, miss, { audit: 'https://a?x=1&y=2', trend: 'https://t' }, true);
assert.ok(m.subject.includes('Brussel') && m.subject.includes('3 without a break'));
assert.ok(m.text.includes('3 shifts of 6h or longer without a break, out of 120 shifts checked (previous week: 5 (down 2))'));
assert.ok(m.html.includes('B&lt;1&gt;') && !m.html.includes('B<1>'));          // escaped
assert.ok(m.html.includes('cid:chart') && m.html.includes('https://a?x=1&amp;y=2'));
assert.strictEqual((m.html.match(/<tr>/g) || []).length, (1 + 2) + (1 + 1));  // weeks table: header + 2 weeks; shifts table: header + 1 shift
// history without the current week gives the same previous-week comparison; first week has no comparison
assert.ok(ctx.buildHubMail_('Brussel', cur, [hist[0]], miss, {}, false).text.includes('previous week: 5'));
assert.ok(!ctx.buildHubMail_('Brussel', cur, [], miss, {}, false).html.includes('cid:chart'));
assert.ok(ctx.buildHubMail_('Brussel', cur, [], miss, {}, false).text.includes('no previous week yet'));
// nothing missing -> no shift table; many shifts are capped
const none = ctx.buildHubMail_('Brussel', ctx.weekRow_('2026-11-06', '2026-11-12', 10, 0), [], [], {}, false);
assert.ok(none.text.includes('No shifts without a break this week.') && !none.html.includes('>Badge<'));
const many = Array.from({ length: 60 }, (_, i) => Object.assign({}, miss[0], { badgeNo: 'B' + i }));
assert.ok(ctx.buildHubMail_('Brussel', cur, hist, many, {}, false).text.includes('... and 10 more'));
console.log('mail ok');
