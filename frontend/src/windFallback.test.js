import { expect, it } from 'vitest';
import { combinedWindPage } from '../../functions/api/wind-timeline.js';
const row=(h,id=h)=>({id,device_id:'A',recorded_at:`2026-11-01T${String(h).padStart(2,'0')}:00:00+05:30`,wind_angle:0,wind_direction:'N'});
const page=(p,o,offset=0,limit=50,start=null,end=null)=>combinedWindPage(async(table,off,size)=>{const rows=table==='wind_data'?p:o;if(rows instanceof Error)throw rows;return rows.slice(off,off+size)},'',start,end,offset,limit,'*');
it('prefers operation logs for matching measurements while keeping other events',async()=>{
 const p=await page([row(12),row(10)],[13,12,11,10,9].map(h=>row(h)));
 expect(p.rows.map(r=>[r.id,r.source])).toEqual([[13,'wind_operation_logs'],[12,'wind_operation_logs'],[11,'wind_operation_logs'],[10,'wind_operation_logs'],[9,'wind_operation_logs']]);
});
it('preserves distinct timestamps and prefers the operation record for a duplicate',async()=>{
 const a=row(10),b={...a,id:20,recorded_at:'2026-11-01T10:30:00+05:30'};
 const rows=(await page([b,{...a,id:99},a,a],[a,row(9),row(9)])).rows;
 expect(rows.map(r=>[r.id,r.source])).toEqual([[20,'wind_data'],[10,'wind_operation_logs'],[9,'wind_operation_logs']]);
});
it('keeps same-time events with different telemetry and matches by timestamp and device',async()=>{
 const timestamp='2026-11-30T04:06:00+05:30';
 const measurement={id:1,device_id:'A',recorded_at:timestamp,wind_direction:'NE',wind_angle:45,battery_percent:80,battery_voltage:12.4};
 const matchingOperation={...measurement,id:2,wind_direction:'ne',wind_angle:'45',battery_percent:'80',battery_voltage:'12.4',status:'SUCCESS'};
 const separateMeasurement={...measurement,id:3,wind_angle:46};
 const otherDevice={...measurement,id:4,device_id:'B'};
 const rows=(await page([measurement,separateMeasurement,otherDevice],[matchingOperation])).rows;
 expect(rows).toHaveLength(3);
 expect(rows.map(r=>[r.id,r.source])).toEqual(expect.arrayContaining([
  [2,'wind_operation_logs'],
  [3,'wind_data'],
  [4,'wind_data'],
 ]));
 expect(rows.find(r=>r.id===2)).toMatchObject({battery_percent:'80',battery_voltage:'12.4'});
});
it('handles primary empty, both empty, nulls and sensor-failure operations honestly',async()=>{
 expect((await page([],[])).rows).toEqual([]);
 const bad={...row(10),wind_angle:null,wind_direction:'-'};
 const p=await page([null,bad],[{...bad,status:'SENSOR_NO_DATA'}]);
 expect(p.rows[0]).toMatchObject({source:'wind_operation_logs',record_kind:'operation',wind_angle:null});
});
it('respects range and merged pagination',async()=>{
 const p=await page([13,12,11,10,9].map(h=>row(h)),[],1,1,new Date('2026-11-01T10:00:00+05:30'),new Date('2026-11-01T13:00:00+05:30'));
 expect(p.rows[0].id).toBe(11);expect(p.has_more).toBe(true);
});
it('degrades safely on either source failure',async()=>{
 const p=await page(new Error('private secret'),[row(9)]); expect(p.partial).toBe(true);expect(p.rows[0].priority_unverified).toBe(true);expect(p.warning).not.toContain('private');
 expect((await page([row(10)],new Error('private'))).rows[0].source).toBe('wind_data');
 expect((await page(new Error(),new Error())).partial).toBe(true);
});
