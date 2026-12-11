import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game, tributeChoices} from '../../src/rules/game.js'
import {deck} from '../../src/rules/cards.js'

test('a finished leader hands the lead to the partner after three passes',()=>{
  const g=new Game()
  g.start(deck(),0)
  g.hands=[['3S'],['3D','4S'],['5H'],['4H']]
  assert.equal(g.act(1,{type:'pass'}),'notYourTurn')
  assert.equal(g.act(0,{type:'pass'}),'illegal')
  assert.equal(g.act(0,{type:'play',cards:['3S','3S']}),'badCards')
  assert.equal(g.act(0,{type:'play',cards:['3S']}),null)
  for(const s of [1,2,3]) assert.equal(g.act(s,{type:'pass'}),null)
  assert.equal(g.turn,2)
  assert.deepEqual(g.lastPlays,[null,null,null,null])
  g.act(2,{type:'play',cards:['5H']})
  assert.deepEqual(g.finished,[0,2,3,1])
  assert.deepEqual(g.levels,['5','2'])
  assert.equal(g.phase,'handOver')
})
test('level changes, ace qualification and unsuccessful attempts',()=>{
  for(const [level,handLevel,order,after,won] of [
    ['Q','Q',[1,3,0,2],'A',false],['8','8',[1,0,3,2],'10',false],
    ['A','A',[1,2,0,3],'A',false],['A','8',[1,3,2,0],'A',false],
    ['A','A',[1,2,3,0],'A',true]
  ] as const) {
    const g=new Game(['2',level])
    g.handLevel=handLevel
    g.finishHand([...order])
    assert.equal(g.levels[1],after)
    assert.equal(g.winner,won?1:null)
  }
})
test('tribute choices exclude wild hearts and returns use natural rank or lowest',()=>{
  assert.deepEqual(tributeChoices(['8H','8C','AS'],'8',false),['8C'])
  assert.deepEqual(tributeChoices(['8H','8C','AS'],'8',true),['8H','8C'])
  assert.deepEqual(tributeChoices(['QS','KC','BJ'],'K',true),['QS'])
})
function nextHand(order:number[],hands:string[][]) {
  const g=new Game()
  g.finishHand(order)
  g.start(hands[0].flatMap((_,i)=>hands.map(h=>h[i])))
  return g
}
test('single tribute, return, refusal and first lead',()=>{
  const g=nextHand([0,1,2,3],[['3S','4H'],['9C','9H'],['BJ','8D'],['BJ','2C']])
  assert.deepEqual(g.pending,[3])
  assert.equal(g.act(3,{type:'tribute',card:'2C'}),'illegal')
  assert.equal(g.act(3,{type:'tribute',card:'BJ'}),null)
  assert.equal(g.act(0,{type:'returnTribute',card:'BJ'}),'illegal')
  assert.equal(g.act(0,{type:'returnTribute',card:'3S'}),null)
  assert.deepEqual(g.hands[3],['2C','3S'])
  assert.equal(g.turn,3)
  const refused=nextHand([0,2,3,1],[['3S'],['BJ'],['4C'],['BJ']])
  assert.equal(refused.tribute?.refused,true)
  assert.equal(refused.turn,0)
})
test('double tribute uses rank then clockwise distance, independently of arrival order',()=>{
  for(const high of ['AS','BJ']) {
    const g=nextHand([2,0,1,3],[['2S'],[high],['4C'],['AD']])
    for(const [from,card] of [[1,high],[3,'AD']] as const) g.act(from,{type:'tribute',card})
    const first=high==='AS'?3:1
    assert.equal(g.tribute?.exchanges.find(e=>e.to===2)?.from,first)
    g.act(0,{type:'returnTribute',card:'2S'})
    g.act(2,{type:'returnTribute',card:'4C'})
    assert.equal(g.turn,first)
  }
})
