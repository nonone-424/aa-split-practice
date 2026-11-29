import assert from "node:assert/strict";
import test from "node:test";
import { parseReceipt } from "../lib/receipt-parse.ts";
import { computeSplit, settleBill } from "../lib/bill.ts";

const rows = [
  "爽口拍黄瓜 1 18 18", "夫妻肺片 1 46 46", "凉拌木耳菜 1 25 25",
  "酱牛肉 1 96 66", "清蒸鲈鱼 1 108 108", "香辣小龙虾 1 108 108",
  "东坡肉 1 68 68", "清炒时蔬 1 32 32", "宫保鸡丁 1 38 38",
  "蒜蓉粉丝蒸扇贝 1 68 68", "扬州炒饭 1 28 29", "玉米排骨汤 1 18 18",
  "餐位费", "6位费 6 0 0", "小计 652",
];
const receipt = parseReceipt(rows);
const bill = {
  mode: "dishes", items: receipt.items, receiptTotalCents: receipt.totalCents,
  serviceCents: 0, sstCents: 0, roundingCents: 0, adjustmentMode: "equal",
  settled: false, payer: { name: "Kai", memberId: "one" },
  members: [
    { id: "one", name: "Kai", claims: receipt.items.slice(0, 5).map(item => item.id) },
    { id: "two", name: "Kai", claims: receipt.items.slice(5, 11).map(item => item.id) },
  ],
};

test("printed totals and conflicting unit prices survive parsing", () => {
  assert.equal(receipt.items.length, 12);
  assert.equal(receipt.totalCents, 65200);
  assert.equal(receipt.items.reduce((sum, row) => sum + row.cents, 0), 62400);
  assert.deepEqual(receipt.items.filter(row => row.quantity * row.unitCents !== row.cents).map(row => row.name), ["酱牛肉", "扬州炒饭"]);
});
test("settlement requires consent for the remaining soup and allocates the exact difference", () => {
  assert.equal(settleBill(bill).settled, false);
  const settled = settleBill(bill, [receipt.items.at(-1).id]);
  assert.ok(settled.settled);
  const result = computeSplit(settled);
  assert.equal(result.allocatedTotalCents, 65200);
  assert.deepEqual(result.shares.map(share => share.adjustmentCents), [1400, 1400]);
  assert.deepEqual(result.shares.map(share => share.totalCents), [28600, 36600]);
});
test("proportional discounts conserve the confirmed amount to the cent", () => {
  const settled = settleBill({...bill, adjustmentMode: "proportional", receiptTotalCents: 61999}, [receipt.items.at(-1).id]);
  const result = computeSplit(settled);
  assert.equal(result.allocatedTotalCents, 61999);
  assert.equal(result.shares.reduce((sum, row) => sum + row.adjustmentCents, 0), -401);
});

test("rounding without a participating payer is allocated across diners and settlement remains frozen",()=>{
  const draft={mode:"dishes",items:[{id:"dish",name:"Dish",cents:1000}],receiptTotalCents:1003,serviceCents:0,sstCents:0,roundingCents:3,payer:{name:"Host",memberId:null},members:[{id:"a",claims:["dish"]},{id:"b",claims:["dish"]}],settled:false};
  const settled=settleBill(draft);
  assert.equal(settled.settled,true);
  assert.equal(computeSplit(settled).allocatedTotalCents,1003);
  assert.deepEqual(computeSplit(settled).shares.map(s=>s.totalCents),[502,501]);
  assert.deepEqual(computeSplit({...settled,receiptTotalCents:9999}),settled.settlement);
});
