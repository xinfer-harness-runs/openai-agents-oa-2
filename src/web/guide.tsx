export type Translate = (en: string, zh: string) => string
export function Guide({ t }: { t: Translate }) {
  return (
    <article className="guide">
      <h1>{t('About Guandan', '关于掼蛋')}</h1>
      <h2>{t('What is Guandan', '什么是掼蛋')}</h2>
      <p>
        {t(
          'Guandan is a climbing card game for two partnerships. Your partner sits opposite you. Together you climb from 2 to ace, one deal at a time.',
          '掼蛋是四人两队的升级游戏。坐在对面的玩家是你的对家。两人合作，一局一局从2打到A。',
        )}
      </p>
      <h2>{t('How to play', '玩法')}</h2>
      <p>
        {t(
          'Two complete decks, including all four jokers, give everyone 27 cards. A random player leads the first hand. Turns go to the right, then across to your partner, then left and back to you. Select cards and press Play. Hint suggests a move.',
          '两副扑克牌共108张，含四张王，每人发27张。首局随机选一人领出，然后按下家、对家、上家的顺序轮流行动。点选手牌后按出牌，也可以按提示。',
        )}
      </p>
      <p>
        {t(
          'Lead any combination. Followers can pass or beat the last play. Once all other players with cards have passed since that play, its owner leads again. Skip empty hands. If the owner has gone out, their partner leads. A leader must play.',
          '领出时可以出任意合法牌型。跟牌可以过，也可以压过桌上最后一手牌。其他有牌的人都过了，最后出牌者再领出；他已出完就由对家领出。跳过没有手牌的玩家。领出时必须出牌。',
        )}
      </p>
      <h2>{t('The rules', '规则')}</h2>
      <h3>{t('Level cards and wild hearts', '级牌与逢人配')}</h3>
      <p>
        {t(
          'Both teams start at 2. Each new hand uses the first finisher’s team level after promotion. Singles rise from 2 through ace, then the level cards, small joker and big joker. At level 8, even the ace loses to an 8. Suits have equal strength. Pairs, triples, full houses and rank bombs use the same order.',
          '双方都从2开始。下一局打头游一队升级后的级别。单张从2到A依次增大，再往上是级牌、小王、大王。打8时，8大于A。花色不分大小。对子、三张、三带二和同点炸弹也用这个顺序。',
        )}
      </p>
      <p>
        {t(
          'The two hearts of the hand level are wild hearts. Each can represent itself or any non-joker, including its suit. Use both together if you like. At level 5, a heart 5 and a 9 form a pair of 9s. With 6, 7, 8 and 9 it can complete a straight ending at 10. The highest legal reading counts. When following, it must fit the previous play or beat it as a bomb.',
          '两张红桃级牌称作逢人配。它们可以当本身，也能代替除王以外的任意点数和花色，两张可以一起用。打5时，红桃5配一张9是对9，配6、7、8、9则可当10组成顺子。按合法解释中最大的一种算；跟牌须同牌型或用更大的炸弹类牌。',
        )}
      </p>
      <h3>{t('Matching a play', '牌型与比较')}</h3>
      <p>
        {t(
          'A single, pair or triple uses one rank. A full house combines three of one rank and two of another. Compare the triple. Follow with the same shape and size at a higher rank. Two identical jokers can pair. Other than singles, those pairs and the four jokers together, jokers cannot join a combination.',
          '单张、对子、三张都是一个点数。三带二用一种点数的三张带另一种点数的一对，比三张的大小。跟牌须相同牌型和张数且点数更高。两小王或两大王能成对。王只可单出、同王成对或四王齐出。',
        )}
      </p>
      <p>
        {t(
          'A straight has five consecutive ranks of mixed suits. Three consecutive pairs and two consecutive triples each take six cards. Compare their highest rank. In runs the level rank stays in its natural place. Ace can sit at either end, as in A2345, AA2233, AAA222, or 10JQKA. Never wrap through ace to 2.',
          '顺子是连续五个点数且花色不全同。三连对是连续三对，钢板是连续两组三张，各六张，都比最高点数。级牌在连牌中仍按原点数算。A可在首尾，如A2345、AA2233、AAA222或10JQKA，但不可跨A循环到2。',
        )}
      </p>
      <h3>{t('Bombs and the straight flush', '炸弹与同花顺')}</h3>
      <p>
        {t(
          'Bombs beat ordinary plays. Four or five of one rank lose to a five-card straight flush. Six to ten of one rank beat the straight flush. More cards beat fewer in rank bombs. At equal size compare rank, or the top card for straight flushes. The four jokers together beat everything.',
          '炸弹能压任何普通牌型。四张、五张同点炸弹小于五张同花顺，六至十张同点炸弹又大于同花顺。同点炸弹先比张数，再比点数；同花顺比最高点数。四王齐出的四大天王最大。',
        )}
      </p>
      <h3>{t('Finishing and promotion', '名次与升级')}</h3>
      <p>
        {t(
          'Your place is the order you empty your hand. Stop when both partners on either team are out. Assign remaining places in turn order after the last finisher. First place earns their team three levels with a second-place partner, two with third, or one with fourth. Only that team rises, at most to ace. To win, already be at ace, play a hand at ace and finish first with your partner second or third. First and fourth stay at ace and try again, with unlimited attempts.',
          '出完牌的顺序决定名次。任一队两人都出完即停局，余下名次从最后出完者的下家起顺排。头游的对家若为二游、三游、末游，分别升三级、两级、一级；另一队不升。最高升到A。已到A的一队，须在打A的局中拿头游且对家第二或第三才能赢得比赛。头游加末游仍留在A，可无限重试。',
        )}
      </p>
      <h3>{t('Tribute and return tribute', '进贡与还贡')}</h3>
      <p>
        {t(
          'After each new deal except the first, fourth gives first their highest non-wild card at the new level. Choose between equal cards. If partners finished first and second, both opponents give. First gets the higher gift and second the lower. On a tie, first gets the gift from the next giver in turn order. If the giver or the two givers together hold both big jokers, they refuse tribute and first leads.',
          '除首局外，每次发牌后，末游向头游进贡新级别下除逢人配外最大的牌。同点任选。头游与二游是对家时，另两人都进贡，大牌给头游，小牌给二游。一样大时，按出牌顺序头游后面的第一个进贡者给头游。进贡方合持两张大王则抗贡，由头游领出。',
        )}
      </p>
      <p>
        {t(
          'For return tribute, send a 2 through 10 back to your giver, even if it is a level card. With none, return your lowest card. The giver leads after single tribute. After double tribute the giver to first leads, including when the gifts tied.',
          '还贡时还给原进贡者一张2到10的牌，级牌也可。若没有则还最小牌。单贡由进贡者领出；双贡由给头游进贡的人领出，同点也如此。',
        )}
      </p>
    </article>
  )
}
