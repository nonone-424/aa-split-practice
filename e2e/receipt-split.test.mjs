import assert from "node:assert/strict";
import test from "node:test";
import { parseReceipt } from "../lib/receipt-parse.ts";
import { computeSplit, settleBill } from "../lib/bill.ts";
import { dishFilterSummary } from "../lib/dish-filter.ts";
import { isRecentBill, rememberRoomActivity, HOME_CONTINUE_WINDOW_MS } from "../lib/bill-activity.ts";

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

test("dish filters display the correct before-fee totals for both diners and update after claims", () => {
  const draft = {
    mode: "dishes", settled: false,
    items: [{id:"a",name:"Rice",cents:1200},{id:"b",name:"Soup",cents:2100},{id:"c",name:"Tea",cents:900}],
    receiptTotalCents: 4620, serviceCents: 420, sstCents: 0, roundingCents: 0,
    payer: {name:"A",memberId:"one"},
    members: [{id:"one",claims:["a","b"]},{id:"two",claims:["b"]}],
  };
  const split=computeSplit(draft);
  for (const [id, mine] of [["one",2250],["two",1050]]) {
    assert.equal(dishFilterSummary(draft,id,split,"all").totalCents,4200);
    assert.equal(dishFilterSummary(draft,id,split,"mine").totalCents,mine);
    const unclaimed=dishFilterSummary(draft,id,split,"unclaimed");
    assert.equal(unclaimed.totalCents,900);
    assert.deepEqual(unclaimed.items.map(item=>item.id),["c"]);
  }
  const updated={...draft,members:[draft.members[0],{id:"two",claims:["b","c"]}]};
  const updatedSplit=computeSplit(updated);
  assert.equal(dishFilterSummary(updated,"two",updatedSplit,"mine").totalCents,1950);
  assert.equal(dishFilterSummary(updated,"one",updatedSplit,"unclaimed").totalCents,0);
  assert.equal(dishFilterSummary(updated,"one",updatedSplit,"all").totalCents,4200);
});

test("home continuation expires after five minutes of local inactivity without losing the bill", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  const store = new Map();
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,value)}});
  try {
    const draft={roomCode:"ABCDEF12",createdAt:10000};
    assert.equal(isRecentBill(draft,10000+HOME_CONTINUE_WINDOW_MS-1),true);
    assert.equal(isRecentBill(draft,10000+HOME_CONTINUE_WINDOW_MS),false);
    rememberRoomActivity(draft.roomCode,20000);
    assert.equal(isRecentBill(draft,20000+HOME_CONTINUE_WINDOW_MS-1),true);
    assert.equal(isRecentBill(draft,20000+HOME_CONTINUE_WINDOW_MS),false);
    assert.equal(draft.createdAt,10000);
  } finally {
    if(original)Object.defineProperty(globalThis,"localStorage",original);
    else delete globalThis.localStorage;
  }
});
