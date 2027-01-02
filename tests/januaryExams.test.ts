import test from 'node:test';
import assert from 'node:assert/strict';
import {writtenEvents,writtenFor,slotText} from '../src/utils/januaryExams.ts';
import {COURSE_ROLES} from '../src/types.ts';
test('12G timetable has unique IDs and no exams on Jan 11–13',()=>{
 assert.equal(new Set(writtenEvents.map(e=>e.id)).size,14);
 assert.deepEqual([...new Set(writtenEvents.map(e=>e.event_date))],[4,5,6,7,8].map(n=>'2027-01-0'+n));
 for(const event of writtenEvents) for(const role of event.targetRoles!) assert.ok(role==='all'||COURSE_ROLES.some(r=>r.id===role));
});
test('each elective is independently matched at either level',()=>{
 for(const level of ['hl','sl']) for(const role of ['physics','biology','chemistry','psychology','digital_society','math','turkish']){
  const id=role+'_'+level;
  const choices=writtenFor([id]).filter(e=>!e.targetRoles!.includes('all'));
  assert.equal(choices.length,1);
  assert.ok(choices[0].targetRoles!.includes(id));
 }
});
test('12G Physics and DS student gets English listening and their Wednesday afternoon paper',()=>{
 const events=writtenFor(['eng_b_hl','titc','math_hl','turkish_sl','physics_sl','digital_society_hl']);
 assert.equal(events.length,11);
 assert.equal(events.filter(e=>e.event_date==='2027-01-05').length,3);
 assert.equal(slotText(events.find(e=>e.title.startsWith('Küreselleşen'))!),'8. ders · 14:50–15:30');
 assert.ok(!events.some(e=>/Biyoloji|Kimya|Psikoloji/.test(e.title)));
});
test('Tuesday listening replaces the student’s fifth lesson, Wednesday uses the exam exception',()=>{
 const papers=writtenFor(['physics_sl','eng_b_hl','math_hl','digital_society_hl','turkish_sl']);
 assert.deepEqual(papers.filter(e=>e.event_date.endsWith('05')).map(e=>[e.period,e.event_time,e.end,e.normal]),[
 [2,'09:00','09:40','Digital Society (HL)'],[5,'11:30','12:10','Fizik (SL)'],[8,'14:50','15:30','Matematik AA (HL)']]);
 assert.deepEqual(papers.filter(e=>e.event_date.endsWith('06')).map(e=>e.event_time),['08:50','14:50']);
 assert.equal(writtenFor(['biology_hl','eng_b_hl']).find(e=>e.period===5)?.normal,'Biyoloji (HL)');
});
