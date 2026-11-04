import {describe,expect,it} from 'vitest';
import {addMonths,monthDays,nextUp,pathDates,planKind,validMoment,validPathSchedule,weekDays,weekStart,whenLabel} from '@/features/plans/calendar';
import {validatePath} from '@/features/paths/document';

const lesson='0b9a6a5e-7d3e-4c41-9d3c-6a1f3d2b1c00';
describe('calendar dates',()=>{
  it('starts weeks on a Monday and fills whole weeks in a month',()=>{
    expect(weekStart('2026-11-08')).toBe('2026-11-02');expect(weekStart('2026-11-02')).toBe('2026-11-02');expect(weekDays('2026-11-04').at(-1)).toBe('2026-11-08');
    const days=monthDays('2026-11-15');expect(days[0]).toBe('2026-10-26');expect(days.length%7).toBe(0);expect(days.at(-1)).toBe('2026-12-06');expect(addMonths('2026-01-31',1)).toBe('2026-02-01');
  });
  it('accepts only real days and clock times',()=>{
    expect(validMoment('2026-11-04T16:30')).toBe('2026-11-04T16:30');
    for(const value of ['2026-02-30T10:00','2026-11-04','2026-11-04T24:00','2026-11-04T10:60',null])expect(()=>validMoment(value)).toThrow(/day and a time/);
    expect(validPathSchedule({start:'2026-11-02',weekdays:[2,0,0,9],time:'09:15'})).toEqual({start:'2026-11-02',weekdays:[0,2],time:'09:15'});
    expect(()=>validPathSchedule({start:'2026-11-02',weekdays:[],time:'09:15'})).toThrow(/day of the week/);expect(planKind('path')).toBe('path');expect(()=>planKind('child')).toThrow();
  });
  it('fills the chosen weekdays in order from the start date',()=>{
    expect(pathDates(4,{start:'2026-11-03',weekdays:[0,2],time:'16:00'})).toEqual(['2026-11-04T16:00','2026-11-09T16:00','2026-11-11T16:00','2026-11-16T16:00']);
  });
  it('picks the soonest lesson from today on, then the first without a date, never a passed day',()=>{
    const item=(scheduledFor:string|null,extra={})=>({scheduledFor,done:false,state:'available',retired:false,...extra});
    const late=item('2026-11-09T10:00'),soon=item('2026-11-04T18:00'),waiting=item(null);
    expect(nextUp([late,waiting,soon,item('2026-11-01T10:00'),item('2026-11-03T10:00',{done:true})],'2026-11-02')).toBe(soon);
    expect(nextUp([item('2026-11-01T10:00'),waiting],'2026-11-02')).toBe(waiting);expect(nextUp([item('2026-11-01T10:00')],'2026-11-02')).toBeNull();
    expect(whenLabel('2026-11-02T16:00','2026-11-02')).toBe('Today at 16:00');expect(whenLabel('2026-11-03T09:05','2026-11-02')).toBe('Tomorrow at 09:05');expect(whenLabel('2026-11-05T09:05','2026-11-02')).toBe('Thursday 5 November at 09:05');
  });
});
describe('parent paths',()=>{
  it('may leave the learning goal empty, while curated paths still need one',()=>{
    const doc={title:'Our walk',description:'',subjectId:'maths',ageMin:4,ageMax:6,goal:'',prerequisites:[],revisionIds:[lesson]};
    expect(validatePath(doc,false,false).goal).toBe('');expect(()=>validatePath(doc)).toThrow(/goal/);
  });
});
