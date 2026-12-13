import {test} from 'node:test'
import assert from 'node:assert/strict'
import {deck, deal, rankValue, readPlay, hint} from '../../src/rules/cards.js'

test('two copies of every face, round-robin dealing and level promotion',()=>{
  const cards=deck(), hands=deal(cards)
  assert.equal(cards.length,108)
  assert.equal(new Set(cards).size,54)
  for(const face of new Set(cards)) assert.equal(cards.filter(c=>c===face).length,2)
  assert.deepEqual(hands[2],cards.filter((_,i)=>i%4===2))
  for(const [a,b] of [['8D','AS'],['SJ','8C'],['BJ','SJ'],['9C','7S']]) assert.ok(rankValue(a,'8')>rankValue(b,'8'))
})
test('all combinations and illegal readings',()=>{
  for(const [input,kind] of [
    ['5H','single'],['SJ SJ','pair'],['3C 3S 3D','triple'],['5H 4C 4D 6S 6C','house'],
    ['AS 2S 3D 4C 5H','straight'],['AS AD 2S 2D 3C 3S','pairs'],['AS AD AC 2S 2D 2C','triples'],
    ['5H 5H 9C 9D','bomb'],['AS 2S 3S 4S 5H','flush'],['SJ SJ BJ BJ','jokers'],
    ['5H SJ',''],['SJ BJ',''],['JS QH KD AC 2C',''],['SJ SJ 3C 3D 3S','']
  ]) assert.equal(readPlay(input.split(' '),'5')?.kind??'',kind,input)
})
test('best legal reading, natural sequences and bomb hierarchy',()=>{
  const read=(s:string,top?:ReturnType<typeof readPlay>)=>readPlay(s.split(' '),'5',top)
  assert.equal(read('5H 6C 7D 8S 9H')?.high,read('6C 7D 8S 9H 10C')?.high)
  const line=['AS','KC KH KS KD','3C 3H 3S 3D 3D','3H 4H 5H 6H 7H','4C 4C 4H 4S 4D 4D','SJ BJ SJ BJ']
  for(let i=1;i<line.length;i++) {
    assert.ok(read(line[i],read(line[i-1])))
    assert.equal(read(line[i-1],read(line[i])),null)
  }
  assert.equal(read('3C 3D',read('4C 4D')),null)
  assert.equal(read('AS 2S 3S 4S 5S',read('9C 9D 9S 9H 9C 9D')),null)
})
test('hints find compound responses and avoid duplicate-card overuse',()=>{
  const top=readPlay('2S 3H 4D 5C 6H'.split(' '),'7')
  const hand='3C 4S 5H 6S 7H 9C'.split(' ')
  assert.ok(readPlay(hint(hand,'7',top),'7',top))
  assert.deepEqual(hint(['3S'],'7',top),[])
})
