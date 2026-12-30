import assert from 'node:assert/strict';
import test from 'node:test';
import {contactProbe} from '../client/art/contact.mjs';
import {terrain} from '../shared/roads.mjs';
import {suspension} from '../shared/drive.mjs';

test('contact point follows paving diagonals, overlapping shoulders, apron and cliff limits',()=>{
  const height=contactProbe(()=>-.2,
    {p:[50,0,0, 55,.2,0, 55,.1,5, 50,.22,5],i:[0,1,2,0,2,3]},
    {p:[50,.09,0, 55,.09,0, 55,.09,5],i:[0,1,2]});
  const near=(a,b)=>assert.ok(Math.abs(a-b)<.00001,a+' ≠ '+b);
  near(height(50,0),.09);
  near(height(55,0),.2);
  near(height(52.5,2.5),.09);
  near(height(50,2.5),.11);
  near(height(55,2.5),.15);
  near(height(51,-.25),-.2);
  near(height(-24,5),.041);
  near(height(670,260),terrain(670,260)-.435);
  const frame=suspension({x:52,z:4,yaw:0},{wheelbase:2,axle:1},height);
  near(frame.heights[0],height(53,5));near(frame.heights[3],height(51,3));
});
