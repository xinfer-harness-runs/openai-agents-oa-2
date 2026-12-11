import { test, expect } from './fixtures.js'
import { deck } from '../../src/rules/cards.js'

test('language follows the reader through the guide and into a signed-in table', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: '中文' }).click()
  await page.getByRole('link', { name: '关于', exact: true }).click()
  await expect(page.getByRole('heading', { name: '关于掼蛋' })).toBeVisible()
  for (const term of [
    '级牌',
    '逢人配',
    '炸弹',
    '同花顺',
    '四大天王',
    '进贡',
    '还贡',
  ])
    await expect(page.locator('article')).toContainText(term)
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('heading', { name: 'The rules' })).toBeVisible()
  await page.goto('/')
  const email=crypto.randomUUID()+'@example.org'
  await page.request.post('/api/signup',{data:{email,password:'longpassword',displayName:'Mei'}})
  await page.getByRole('link',{name:'Sign in',exact:true}).click()
  await page.getByLabel('Email',{exact:true}).fill(email)
  await page.getByLabel('Password',{exact:true}).fill('longpassword')
  await page.getByRole('button',{name:'Sign in',exact:true}).click()
  await page
    .getByRole('button', { name: 'Start a table with three bots' })
    .click()
  await expect(
    page.getByRole('region', { name: 'your hand' }).getByRole('button'),
  ).toHaveCount(27)
  await expect(
    page.getByRole('region', { name: 'you', exact: true }),
  ).toContainText('Mei')
})
for (const width of [1280, 390])
  test(
    'play a full hand with three bot seats at width ' + width,
    async ({ page, request }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 720 })
      const t = await (
        await request.post('/test/tables', {
          data: {
            seats: ['open', 'bot', 'bot', 'bot'],
            deck: deck(),
            firstLeader: 0,
            botDelayMs: 4,
          },
        })
      ).json()
      await request.post('/test/tables/' + t.tableId + '/start')
      await page.goto('/play/' + t.tableId + '?token=' + t.seatTokens[0])
      const region = (name: string) =>
        page.getByRole('region', { name, exact: true })
      const hand = region('your hand'),
        turn = page.getByRole('status', { name: 'turn' })
      await expect(turn).toHaveText('Your turn')
      const names = [
        'partner',
        'previous opponent',
        'next opponent',
        'you',
        'your hand',
      ]
      async function boxes() {
        return Promise.all(
          names.map(async (n) => (await region(n).boundingBox())!),
        )
      }
      const before = await boxes()
      const [p, l, r, me, h] = before
      expect(p.y).toBeLessThan(l.y)
      expect(me.y).toBeGreaterThan(r.y)
      expect(r.x).toBeGreaterThan(l.x + l.width)
      if (width === 390) {
        expect(l.x).toBeLessThanOrEqual(12)
        expect(h.x).toBeLessThanOrEqual(12)
        const [a, b] = await Promise.all(
          [0, 1].map((i) => hand.getByRole('button').nth(i).boundingBox()),
        )
        expect(b!.x - a!.x - a!.width).toBeGreaterThanOrEqual(8)
      }
      await hand.getByRole('button').first().click()
      await page.getByRole('button', { name: '中文' }).click()
      await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
      await expect(
        region('我的手牌').getByRole('button', { pressed: true }),
      ).toHaveCount(1)
      await page.getByRole('button', { name: 'English' }).click()
      for (let n = 0; n < 120; n++) {
        await expect(turn).toHaveText(/Your turn|Hand over/)
        if ((await turn.innerText()) === 'Hand over') break
        await page.getByRole('button', { name: 'Hint' }).click()
        if (await hand.getByRole('button', { pressed: true }).count())
          await page.getByRole('button', { name: 'Play', exact: true }).click()
        else
          await page.getByRole('button', { name: 'Pass', exact: true }).click()
        await expect(hand.getByRole('button', { pressed: true })).toHaveCount(0)
        const after = await boxes()
        for (let i = 0; i < before.length; i++)
          for (const k of ['x', 'y', 'width', 'height'] as const)
            expect(Math.abs(after[i][k] - before[i][k])).toBeLessThanOrEqual(2)
      }
      await expect(turn).toHaveText('Hand over')
      await expect(region('you')).toContainText(/1st|2nd|3rd|4th/)
    },
  )
test('expired leader deadline survives reload and notices reach the other seat', async ({
  page,
  request,
}) => {
  const t = await (
    await request.post('/test/tables', {
      data: {
        seats: Array(4).fill('open'),
        firstLeader: 0,
        clockSeconds: 0.35,
      },
    })
  ).json()
  await request.post('/test/tables/' + t.tableId + '/start')
  await page.goto('/play/' + t.tableId + '?token=' + t.seatTokens[1])
  await expect(page.getByRole('alert')).toContainText('Time is up')
  await page.reload()
  await expect(page.getByRole('timer', { name: 'time left' })).toHaveText('0')
  await expect(page.getByRole('alert')).toContainText('lead')
})

import { finishFirstHand, orderedDeal } from '../hand-fixture.js'

test('both givers can select tribute concurrently and all seats see the exchange', async ({
  page,
  context,
  request,
  baseURL,
}) => {
  const { tableId, seatTokens } = await (
    await request.post('/test/tables', {
      data: { seats: Array(4).fill('open'), firstLeader: 0, deck: deck() },
    })
  ).json()
  const endpoint = '/test/tables/' + tableId
  await request.post(endpoint + '/start')
  await finishFirstHand(baseURL!, seatTokens)
  await request.post(endpoint + '/deck', {
    data: { deck: orderedDeal([['9C'], ['SJ'], ['BJ', 'SJ'], ['BJ']]) },
  })
  await request.post(endpoint + '/start')
  const pages = [
    page,
    ...(await Promise.all([1, 2, 3].map(() => context.newPage()))),
  ]
  await Promise.all(
    pages.map((p, i) => p.goto('/play/' + tableId + '?token=' + seatTokens[i])),
  )
  const hand = (i: number) =>
    pages[i].getByRole('region', { name: 'your hand' })
  const play = (i: number) =>
    pages[i].getByRole('button', { name: 'Play', exact: true }).click()
  await expect(
    hand(1).getByRole('button', { name: 'small joker' }),
  ).toBeEnabled()
  await expect(hand(3).getByRole('button', { name: 'big joker' })).toBeEnabled()
  await hand(1).getByRole('button', { name: 'small joker' }).click()
  await hand(3).getByRole('button', { name: 'big joker' }).click()
  await play(3)
  await expect(pages[1].getByRole('status', { name: 'tribute' })).toContainText(
    'offered the big joker',
  )
  await expect(hand(1).getByRole('button', { pressed: true })).toHaveCount(1, {
    timeout: 1500,
  })
  await play(1)
  await expect(
    hand(0).getByRole('button', { name: 'big joker' }),
  ).toBeDisabled()
  await hand(0).getByRole('button', { name: '9 of clubs' }).first().click()
  await play(0)
  await pages[2].getByRole('button', { name: 'Hint' }).click()
  await play(2)
  const status = pages[0].getByRole('status', { name: 'tribute' })
  await expect(status).toContainText(
    'Previous opponent gave you the big joker.',
  )
  await expect(status).toContainText('You returned the 9 of clubs.')
  await expect(
    pages[0].getByRole('region', { name: 'previous opponent' }),
  ).toContainText('3rd')
  await expect(
    pages[0]
      .getByRole('region', { name: 'you', exact: true })
      .getByRole('img', { name: '9 of clubs' }),
  ).toBeVisible()
  await pages[3].getByRole('button', { name: 'Hint' }).click()
  await play(3)
  await expect(status).toContainText('big joker')
  await expect(
    pages[0].getByRole('region', { name: 'previous opponent' }),
  ).not.toContainText('3rd')
})
