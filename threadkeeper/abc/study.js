'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const stories = [
    {
      prompt: 'Thư viện muốn cho mượn hạt giống. Theo bạn, nên tổ chức việc này như thế nào?',
      summary: 'Thư viện đang tìm cách cho mượn hạt giống.',
      suggestion: 'Có thể mở một góc hướng dẫn người mới trồng cây.'
    },
    {
      prompt: 'Lớp học cần một góc yên tĩnh để đọc sách. Theo bạn, nên bố trí ra sao?',
      summary: 'Lớp học muốn có một chỗ đọc sách yên tĩnh.',
      suggestion: 'Có thể đặt kệ sách thấp để ngăn góc đọc với lối đi.'
    },
    {
      prompt: 'Khu phố được tặng một chiếc ghế dài. Theo bạn, nên đặt ghế ở đâu và vì sao?',
      summary: 'Khu phố đang chọn nơi đặt chiếc ghế mới.',
      suggestion: 'Có thể đặt ghế dưới bóng cây gần chỗ đợi xe buýt.'
    }
  ];
  const arms = ['ABC','BCA','CAB','ACB','CBA','BAC'];
  const topics = ['123','312','231','213','321','132'];
  const pages = ['setup','prepare','breaktime','ready','return','review','done'];
  const ratings = {
    same:'Đúng ý', partial:'Đúng một phần', different:'Lệch ý ngoài ý muốn',
    changed:'Chủ động đổi ý', unsure:'Chưa chắc', pass:'Không trả lời', missing:'Chưa nhớ ra'
  };
  const duration = 30000;
  let stage, timer, start, privateMark, current, session, pair = 0;
  const elapsed = () => Math.max(0, Math.round(performance.now() - start));
  function show(next, label, focus = true) {
    stage = next;
    for (const p of pages) $(p).hidden = p !== next;
    $('tag').textContent = label;
    $('erase').hidden = next === 'setup';
    $('count').textContent = current ? 'Lượt ' + current.position + ' / 3' : '3 lượt';
    if (focus) $(next).querySelector('h1').focus();
  }
  function setupOrders() {
    const parallel = $('design').value === 'parallel';
    $('order').replaceChildren();
    for (let i = 1; i <= (parallel ? 18 : 6); i++) {
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = 'Thẻ ' + i;
      $('order').append(opt);
    }
    $('plan').textContent = parallel
      ? 'Dùng thẻ do người điều phối cấp. Cả ba lượt cùng một cách hỗ trợ. Không tự chọn số khi tham gia nghiên cứu.'
      : 'Thử cả ba cách theo thứ tự trên thẻ. Có thể gặp một gợi ý do AI soạn trước, chỉ dựa trên tình huống giả định.';
  }
  function clearScreen() {
    clearInterval(timer);
    privateMark = '';
    for (const id of ['selfcue','match','agency']) $(id).value = '';
    for (const id of ['prompt','reminder','condition','time','note','left','right']) $(id).textContent = '';
    $('results').replaceChildren();
    $('match').disabled = false;
    $('pause').disabled = $('next').disabled = true;
  }
  function reset(focus = true) {
    clearScreen();
    session = current = null;
    $('design').value = 'practice';
    setupOrders();
    show('setup','Bản thử tại bàn',focus);
  }
  function prepare() {
    clearScreen();
    const index = session.rounds.length;
    const row = (session.order-1)%6;
    current = {
      position:index+1, topic:Number(topics[row][index]),
      arm:session.schema === 'threadkeeper-abc-1' ? arms[row][index] : 'ABC'[Math.floor((session.order-1)/6)]
    };
    $('prompt').textContent = stories[current.topic-1].prompt;
    show('prepare','Giữ ý riêng');
  }
  function numbers() {
    // Same sequence for every trial. No performance score.
    const i = pair++;
    const a = (i*17+23)%90+10;
    const b = (i*29+40)%90+10;
    $('left').textContent = a;
    $('right').textContent = b === a ? b+1 : b;
  }
  function interrupted(skipped) {
    if (stage !== 'breaktime') return;
    clearInterval(timer);
    current.breakMs = elapsed();
    current.skipped = skipped;
    show('ready','Kết thúc khoảng nghỉ');
  }
  function tick() {
    const left = duration - elapsed();
    if (left <= 0) return interrupted(false);
    $('time').textContent = 'Còn ' + Math.ceil(left/1000) + ' giây';
  }
  function validate() {
    $('next').disabled = !$('match').value || !$('agency').value;
  }
  function finish(lost) {
    if (stage !== 'return') return;
    current.replyMs = lost ? null : elapsed();
    $('reminder').textContent = $('condition').textContent = '';
    $('match').disabled = lost;
    $('match').value = lost ? 'missing' : '';
    $('next').textContent = current.position === 3 ? 'Xem lại ba lượt' : 'Sang lượt tiếp';
    validate();
    show('review','Tự đánh giá');
  }
  function report() {
    clearScreen();
    current = null;
    const rehearsal = session.schema === 'threadkeeper-abc-1' || session.rounds.some(r => r.skipped);
    $('note').textContent = rehearsal ? 'Phiên tập thử. Không gộp với số liệu từ ba nhóm độc lập.'
      : 'Phiên ba nhóm. Mỗi người chỉ đóng góp một phiên.';
    for (const r of session.rounds) {
      const li = document.createElement('li');
      const time = r.replyMs === null ? 'Không có thời gian trả lời' : (r.replyMs/1000).toFixed(1) + ' giây';
      const agency = r.agency === null ? 'bỏ qua' : r.agency + '/5';
      li.textContent = 'Lượt ' + r.position + ' · ' + r.arm + ' · ' + ratings[r.outcome] + ' · ' + time + ' · Làm chủ ' + agency;
      $('results').append(li);
    }
    show('done','Kết quả riêng');
  }
  $('design').onchange = setupOrders;
  $('begin').onclick = () => {
    if (stage !== 'setup') return;
    session = {
      schema:$('design').value === 'parallel' ? 'threadkeeper-abc-parallel-1' : 'threadkeeper-abc-1',
      order:Number($('order').value), rounds:[]
    };
    prepare();
  };
  $('selfcue').oninput = () => { $('pause').disabled = !$('selfcue').value.trim(); };
  $('pause').onclick = () => {
    if (stage !== 'prepare' || !$('selfcue').value.trim()) return;
    privateMark = current.arm === 'C' ? $('selfcue').value.trim() : '';
    $('selfcue').value = $('prompt').textContent = '';
    $('pause').disabled = true;
    pair = 0;
    start = performance.now();
    show('breaktime','Đổi việc');
    numbers();
    timer = setInterval(tick, 125);
    tick();
  };
  $('left').onclick = $('right').onclick = () => { if (stage === 'breaktime') numbers(); };
  $('practiceSkip').onclick = () => interrupted(true);
  $('resume').onclick = () => {
    if (stage !== 'ready') return;
    const story = stories[current.topic-1];
    $('condition').textContent = {
      A:'A · Không có lời nhắc', B:'B · AI soạn trước', C:'C · Dấu nhắc của bạn'
    }[current.arm];
    $('reminder').textContent = {
      A:'', B:'Tóm tắt · ' + story.summary + '\n\nGợi ý · ' + story.suggestion, C:privateMark
    }[current.arm];
    privateMark = '';
    show('return','Trở lại');
    start = performance.now();
  };
  $('lost').onclick = () => finish(true);
  $('finish').onclick = () => finish(false);
  $('match').onchange = $('agency').onchange = validate;
  $('next').onclick = () => {
    if (stage !== 'review' || !$('match').value || !$('agency').value) return;
    current.outcome = $('match').value;
    current.agency = $('agency').value === 'pass' ? null : Number($('agency').value);
    session.rounds.push(current);
    if (session.rounds.length === 3) report();
    else prepare();
  };
  $('export').onclick = () => {
    if (stage !== 'done') return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(session,null,2)], {type:'application/json'}));
    a.download = 'threadkeeper-abc.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('erase').onclick = () => reset();
  window.addEventListener('pagehide', () => reset(false));
  window.addEventListener('pageshow', () => reset(false));
  reset(false);
})();
