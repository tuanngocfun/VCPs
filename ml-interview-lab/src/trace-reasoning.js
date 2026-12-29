// Each lane has the same input key in both views, so switching keeps the selected example.
const reasoningTraces = {
  clone: alt => {
    const seen = new Map([[alt ? 'R' : 'start', 'R′']])
    const rows = [['R','U','box'], ['R','V','box'], ['U','R','start'], ['V','U','box']].map(([from,to,label],i) => {
      const key = alt ? to : label
      const fresh = !seen.has(key)
      if (fresh) seen.set(key, to + '′')
      const target = seen.get(key)
      const source = from + '′'
      const skipped = !alt && from === 'V'
      const why = [
        'The first `box` creates \\(U\'\\). Register it in `copies` before exploring its edges so a cycle can find the copy.',
        alt ? '\\(U\\) and \\(V\\) share a label but have distinct object identities. \\(R\'\\) now has two distinct children.' : 'The key `box` already maps to \\(U\'\\). The second edge duplicates the first and \\(V\\) never enters the queue.',
        '\\(R\\) was registered at the start. Reusing \\(R\'\\) closes the cycle without another allocation.',
        alt ? '\\(V\'\\) points to the existing \\(U\'\\). Both parents share exactly one copy of \\(U\\).' : '\\(V\\) was mistaken for \\(U\\) on edge 2, so this outgoing edge is never visited. A label collision can erase a whole branch.'
      ][i]
      return {
        cells:[from + ' → ' + to, skipped ? 'V never queued' : 'key ' + key, skipped ? 'No lookup' : (fresh ? 'New ' : 'Reuse ') + target, skipped ? 'Missing edge' : source + ' → ' + target],
        why, code:skipped ? 'assert V not in visited' : fresh ? 'copies[key] = Node(child.label)' : 'parent_copy.edges.append(copies[key])'
      }
    })
    return {title:'Two boxes, one missing edge', intro:'Root \\(R\\) is already copied under label `start`, and its two children \\(U\\) and \\(V\\) are both named `box`.', choices:['Label keys','Object keys'], columns:['Edge','Lookup','Allocation','Copy'], rows}
  },

  experiment: alt => {
    const rows = [['Control',40,50],['Trial',36,40]].map(([name,wins,active]) => {
      const n = alt ? 60 : active
      return {cells:[name + ' · 60', wins + ' finished', 'Divide by ' + n, (100*wins/n).toFixed(1) + '%'],
        why: alt ? 'All 60 assigned users have known outcomes. Keeping the ' + (60-active) + ' who never clicked preserves the randomized comparison.' : 'Filtering to clickers drops ' + (60-active) + ' known nonfinishers in this arm. Clicking happened after assignment.',
        code:alt ? 'rate = sum(finished) / len(assigned)' : 'rate = sum(finished) / sum(clicked)'}
    })
    rows.push({cells:['Trial − control',alt?'60.0% − 66.7%':'90% − 80%',alt?'−6.7 pp':'+10 pp',alt?'Lower overall':'Higher per clicker'],
      why:alt?'Using unrounded fractions gives \\(\\frac{36}{60} - \\frac{40}{60} \\approx -6.7\\text{ pp}\\). This small example shows a sign reversal, with no evidence yet about statistical significance.':'The selected clickers look \\(+10\\text{ pp}\\) better, but the trial itself changed who entered that subset.',
      code:'difference = trial_rate - control_rate'})
    return {title:'Who disappeared from the denominator?',intro:'Each arm assigns 60 people, every finisher clicks first, and all outcomes are observed.', choices:['Clickers only','All assigned'],columns:['Arm','Success','Denominator','Rate'],rows}
  },

  pairs: alt => ({
    title:'Swap two items in a tote',
    intro:'A toy handling rule accepts scores \\(\\le 10\\) and sees the same two loads \\((a, b)\\) in either order.',
    choices:['Order matters','Symmetric sum'], columns:['Pair','Loads','Score','Decision'],
    rows:[['A + B',2,5],['B + A',5,2],['C + C',3,3]].map(([pair,a,b]) => {
      const score = alt ? 1.5*(a+b) : 2*a+b
      return {cells:[pair, a + ' and ' + b, alt ? '1.5 × ' + (a+b) + ' = ' + score : '2 × ' + a + ' + ' + b + ' = ' + score, score<=10 ? 'Accept' : 'Reject'],
        why:a===b?'Both rules give \\(9\\) for identical inputs \\((3, 3)\\). Equal-load tests alone cannot reveal an ordering bug.':alt?'Averaging both orderings gives \\(1.5(a + b) = 10.5\\) in either direction. Symmetry fixes the inconsistency, while the decision threshold still needs validation.':'Double weight on the first load yields \\(2a + b = ' + score + '\\). Swapping the same items moves the score across the threshold of \\(10\\).',
        code:alt?'score = 1.5 * (a + b)':'score = 2 * a + b'}
    })
  }),

  disagreement: alt => ({
    title:'Resolve a dispute over speed',
    intro:'In this fictional review, two engineers compare inference engines on an agreed limit of 90 ms at the 95th percentile.',
    choices:['Typical latency','Tail latency'],columns:['Engine','Metric','Observation','Review'],
    rows:[
      {cells:['Current',alt?'p95':'Median',alt?'82 ms':'43 ms',alt?'Within limit':'Slower median'],
        why:alt?'At 82 ms the current service has 8 ms of room. Start by applying the same target to both engines.':'A 43 ms median describes a typical request. It cannot establish compliance with the p95 target.',
        code:alt?'Our current engine clears the agreed target by eight milliseconds.':'I first compared the two medians on the same requests.'},
      {cells:['Candidate',alt?'p95':'Median',alt?'118 ms':'31 ms',alt?'28 ms over':'12 ms faster'],
        why:alt?'The candidate exceeds the limit by 28 ms. The other engineer’s concern changes the recommendation.':'The 12 ms gain explains the initial enthusiasm, but the original question concerned slow requests.',
        code:alt?'My colleague was right to ask about slow requests, so I recommended holding the switch.':'I liked the twelve millisecond improvement, and I asked what the median might hide.'}
    ]
  }),

  'experiment-setback': alt => ({
    title:'Trace a contaminated test result',
    intro:'In a fictional field study, two bird classifiers see 100 test clips, including 30 excerpts from recordings used for training.',
    choices:['All clips','Fresh clips'],columns:['System','Correct','Accuracy','Readout'],
    rows:[
      {cells:['Baseline',alt?'49 / 70':'69 / 100',alt?'70%':'69%','Reference'],
        why:alt?'Excluding 20 correct and 10 incorrect overlapping clips leaves 49 correct. The baseline needs the same filter.':'The baseline recognized 20 overlapping clips and 49 independent ones. Pooling them obscures the target population.',
        code:alt?'I rescored both systems on exactly the same seventy fresh clips.':'I owned the split and missed that excerpts could share a source recording.'},
      {cells:['New model',alt?'48 / 70':'78 / 100',alt?'68.6%':'78%',alt?'−1.4 pp':'+9 pp'],
        why:alt?'On fresh clips the difference is a single correct answer against the candidate. A claim of improvement needs independent confirmation.':'All 30 overlapping clips were correct. That advantage more than accounts for the apparent nine-point gain.',
        code:alt?'I withdrew the improvement claim and asked for a fresh recording-level evaluation.':'I paused the announcement when all thirty overlapping examples came back correct.'}
    ]
  }),

  'coach-debug': alt => ({
    title:'Can the learner spot padding?',
    intro:'In a fictional coaching session a teammate averages two real token losses of 2 and 4 with two zeroed padding positions.',
    choices:['Quick patch','Guided check'],columns:['Case','Observation','Action','Evidence'],
    rows:[
      {cells:['Batch A','6 ÷ 4 = 1.5',alt?'Ask for prediction':'Supply fix','6 ÷ 2 = 3'],
        why:alt?'Asking for the answer before running code lets the learner identify the two valid positions and explain the denominator.':'Giving the correct divisor of 2 resolves this batch. It leaves the learner’s reasoning untested.',
        code:alt?'Before we run it, which positions should count toward the mean?':'I changed the denominator to the count of valid tokens.'},
      {cells:['Batch B','9 ÷ 6 = 1.5',alt?'Learner tests 3':'Mentor patches', '9 ÷ 3 = 3'],
        why:alt?'Three valid tokens make the mean 3. A new test that the learner writes independently gives evidence of transfer.':'The second batch has three valid positions. A second mentor fix tells us who completed the task but little about independent skill.',
        code:alt?'They caught the denominator on a new batch and added a test for extra padding.':'I fixed the second example myself, so I could not tell whether the lesson stuck.'}
    ]
  }),

  'unclear-brief': alt => ({
    title:'Which promise did we break?',
    intro:'A fictional courier compares delivery hours with the original promise or revised ETA, counting exact deadlines as on time.',
    choices:['Revised ETA','Original promise'],columns:['Parcel','Delivered','Cutoff','Label'],
    rows:[['P1',16,15,17],['P2',13,14,12],['P3',18,18,18]].map(([id,actual,promise,eta]) => {
      const cutoff = alt ? promise : eta
      return {cells:[id,actual + ' h',cutoff + ' h',actual>cutoff?'Late':'On time'],
        why:id==='P3'?'Exactly 18 h meets the deadline under both definitions. A boundary example makes the contract testable.':id==='P1'?'A delivery at 16 h misses the 15 h promise but beats the 17 h estimate. Revising a deadline can hide customer harm.':'The courier delivered at 13 h, after the optimistic 12 h update but before the 14 h promise. The two definitions answer different questions.',
        code:id==='P3'?'Can we agree that delivery exactly at the deadline counts as on time?':alt?'I would freeze the promise made at checkout for our customer metric.':'I would use the revised estimate only to study the quality of our updates.'}
    })
  }),

  'release-guard': alt => ({
    title:'Which messages went missing?',
    intro:'A fictional support team requires at least 90% routing accuracy in every language before rollout.',
    choices:['Current router','Candidate'],columns:['Language','Correct','Rate','Decision'],
    rows:[
      {cells:['Language A',alt?'882 / 900':'855 / 900',alt?'98%':'95%','Pass'],
        why:'This language supplies 900 of the 1,000 tickets, so each point of gain contributes nine more correct routes.',
        code:'I would show the largest group separately so its size is visible.'},
      {cells:['Language B',alt?'80 / 100':'92 / 100',alt?'80%':'92%',alt?'Fail':'Pass'],
        why:alt?'Twelve fewer messages reach the right team. The new rate is ten points below the agreed floor.':'The existing 92% clears the threshold by two points. Use the same 100 labeled tickets for both systems.',
        code:alt?'I asked the release owner to hold the change and review the newly misrouted tickets.':'I recorded our current error count before comparing the new router.'},
      {cells:['All tickets',alt?'962 / 1000':'947 / 1000',alt?'96.2%':'94.7%',alt?'Hold release':'Pass both'],
        why:alt?'An extra 27 correct routes in A conceal 12 lost in B. The aggregate rises by 1.5 points while B fails the rule.':'Both language groups pass individually. That fact justifies the decision under this rule.',
        code:alt?'The higher average conceals a failure in one language, so I recommend keeping the current system.':'Our baseline passes both language checks.'}
    ]
  }),

  'exec-brief': alt => ({
    title:'Explain the pilot budget',
    intro:'A fictional team pays $5 extra per thousand summaries and has a $900 monthly pilot cap.',
    choices:['5% traffic','10% traffic'],columns:['Scenario','Monthly requests','Pilot volume','Extra cost'],
    rows:[['Expected',1600000],['Busy month',2000000]].map(([name,n]) => {
      const pilot = n * (alt ? 0.10 : 0.05)
      const cost = pilot / 1000 * 5
      return {cells:[name,n/1000000 + ' million',pilot/1000 + 'k','$' + cost],
        why:'At ' + pilot/1000 + ' thousand calls the extra spend is $' + cost + '. ' + (cost>900?'Without a hard cap we overspend by $100.':'We have $' + (900-cost) + ' of headroom.'),
        code:cost>900?'We need a hard stop at 180,000 pilot calls or a smaller rollout.':'I estimate $' + cost + ' in extra serving charges at this traffic level.'}
    })
  }),

  'eval-awareness': alt => ({
    title:'Count the wrapper-sensitive pairs',
    intro:'Each of 30 independent tasks is graded twice under a plain prompt and an audit cue, with presentation order randomized.',
    choices:['Plain prompt','Audit cue'],columns:['Pair group','Tasks','Passes','Test role'],
    rows:[
      {cells:['Both pass','18','18','Concordant'],why:'All 18 pass under both wrappers. They contribute to accuracy but carry no directional evidence in a paired sign test.',code:'agree_pass = sum(a and b for a, b in pairs)'},
      {cells:['Plain only','1',alt?'0':'1','Discordant'],why:'One task switches from pass to fail under the cue. Retain the adverse direction when computing the paired test.',code:'losses = sum(a and not b for a, b in pairs)'},
      {cells:['Audit only','9',alt?'9':'0','Discordant'],why:'Nine gains versus one loss (\\(n_{01} = 9,\\ n_{10} = 1\\)) give a two-sided exact McNemar \\(p\\)-value of \\(\\frac{2(1+10)}{2^{10}} = \\frac{22}{1024} \\approx 0.0215\\). A wrapper effect alone cannot identify intent.',code:'p = 2 * (1 + 10) / 2**10'},
      {cells:['Both fail','2','0',alt?'Total 27 / 30':'Total 19 / 30'],why:'Both failures stay in the denominator of 30. The eight additional passes under the cue come entirely from the ten discordant tasks.',code:'rate = sum(pair[arm] for pair in pairs) / 30'}
    ]
  }),

  'paper-critique': alt => ({
    title:'Give the baseline equal compute',
    intro:'Two fictional retrieval methods answer the same 200 queries per seed, with the candidate always allowed four retrieval calls.',
    choices:['One baseline call','Four baseline calls'],columns:['Seed','Baseline hits','New hits','Gap'],
    rows:[[11,138,150,152],[23,144,153,151],[37,135,149,149]].map(([seed,cheap,matched,candidate]) => {
      const baseline = alt ? matched : cheap
      const delta = (candidate-baseline)/2
      return {cells:['Seed ' + seed,baseline + ' / 200',candidate + ' / 200',(delta>0?'+':'') + delta + ' pp'],
        why:alt?'With four calls each the candidate scores ' + (delta===0?'the same as the baseline.':'exactly ' + Math.abs(candidate-baseline) + (delta>0?' more hits.':' fewer hits.')) + ' Across these seeds the mean gap is zero.':'A ' + delta + '-point gap mixes the change in method with three extra retrieval calls. Compare at equal budgets before attributing the gain.',
        code:'gap_pp = 100 * (' + candidate + ' - ' + baseline + ') / 200'}
    })
  }),

  kl: alt => {
    let total = 0
    const rows = [['Red',0.5,0.8],['Blue',0.4,0.19],['Gold',0.1,0.01]].map(([label,p,q]) => {
      const [a,b] = alt ? [q,p] : [p,q]
      const term = a * Math.log(a/b)
      total += term
      return {cells:[label,a.toFixed(2),a.toFixed(2) + ' / ' + b.toFixed(2), term.toFixed(4) + ' nats'],
        why:label==='Gold'?'The rare event has \\(P(\\text{Gold}) = 0.10\\) and \\(Q(\\text{Gold}) = 0.01\\). Weighting by \\(' + a.toFixed(2) + '\\) gives a ' + (alt?'small negative':'large positive') + ' contribution.':'The ratio is \\(' + a.toFixed(2) + '/' + b.toFixed(2) + ' \\approx ' + (a/b).toFixed(3) + '\\), so this term is ' + (term<0?'negative':'positive') + '. Individual terms may be negative even though \\(D_{\\text{KL}} \\ge 0\\).',
        code:'term = ' + a + ' * log(' + a + ' / ' + b + ')'}
    })
    rows.push({cells:['Total','1.00','Sum of terms',total.toFixed(4) + ' nats'],why:'The full divergence is \\(' + total.toFixed(4) + '\\text{ nats}\\) using unrounded terms. Swapping \\(P\\) and \\(Q\\) changes both the log-ratios and the weighting distribution.',code:alt?'kl = sum(q * log(q / p) for p, q in pairs)':'kl = sum(p * log(p / q) for p, q in pairs)'})
    return {title:'Which distribution pays for a miss?',intro:'Compare the same three outcomes under target \\(P\\) and approximation \\(Q\\) using natural logarithms: \\(D_{\\text{KL}}(P\\|Q) = \\sum_x P(x)\\ln\\frac{P(x)}{Q(x)}\\).',choices:['KL(P ‖ Q)','KL(Q ‖ P)'],columns:['Outcome','Weight','Ratio','Contribution'],rows}
  }
}
