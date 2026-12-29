// The animation, capacity exercise and stepper share the same units and assumptions.
function edgePlan(bits,tokens=2048,weights=512e6){
  const packed=weights*bits/8/2**20, scales=weights/64*2/2**20;
  const kv=2*16*4*64*2*tokens/2**20, workspace=96;
  return {packed,scales,kv,workspace,total:packed+scales+kv+workspace};
}
function tutorPairs(leaks){
  const gains=40-leaks, losses=10, n=500-leaks;
  return {n,gains,losses,base:310,next:300+gains,delta:100*(gains-losses)/n};
}

const frontierTraces={
  compress:alt=>{
    const bits=alt?8:4,{packed,scales,kv,workspace,total}=edgePlan(bits);
    const mib=x=>x.toFixed(2)+' MiB';
    return {
      title:'Will the tablet finish a 2,048-token session?',
      intro:'Keep the student and cache geometry fixed. Only change the weight precision. Track peak resident memory against 512 MiB, assuming all four allocations overlap.',
      choices:['INT4','INT8'],columns:['Allocation','Count','Added','Resident'],
      rows:[
        {cells:['Weights','512M × '+bits+' bits',mib(packed),mib(packed)],code:`weights = 512_000_000 * ${bits} / 8`,why:'Assume dense packing without padding. The parameter count stays fixed when the representation changes.'},
        {cells:['Scales','8M × 2 B',mib(scales),mib(packed+scales)],code:'scales = (512_000_000 // 64) * 2',why:'Each group has a single FP16 scale. A different format could add zero points or alignment bytes.'},
        {cells:['KV cache','2,048 × 16 KiB',mib(kv),mib(packed+scales+kv)],code:'kv = 2048 * 2 * 16 * 4 * 64 * 2',why:'Count keys and values in 16 layers with four KV heads, 64 components each and two bytes per component. Weight quantization leaves this cache unchanged.'},
        {cells:['Workspace','1 buffer',mib(workspace),mib(total)],code:'fits = weights + scales + kv + 96 * 2**20 <= 512 * 2**20',why:alt?'Over budget by '+mib(total-512)+'. Try distilling into a smaller student if the hardware favors INT8. Recheck quality and speed.':mib(512-total)+' remains for unexpected overhead. Measure peak allocation and sustained decode on the actual device.'}
      ]
    };
  },
  'self-improve':alt=>{
    const {n,gains,losses,base,next,delta}=tutorPairs(alt?20:0);
    return {
      title:'Audit the same questions before and after training',
      intro:'One response per model per family. In the overlap scenario, 20 apparent wins share a template with the training data. Follow the paired counts after excluding those rows for diagnosis.',
      choices:['Clean split','20 overlaps'],columns:['Family','Base','Student','Net wins'],
      rows:[
        {cells:['300 shared','Pass','Pass','0'],code:'both_correct = 300',why:'Both models already solve these. Count them once in the denominator and give neither model a win.'},
        {cells:[gains+' gains','Miss','Pass','+'+gains],code:`wins = 40 - ${alt?20:0}`,why:alt?'Removing overlaps only from wins changes the sample. This sensitivity check cannot restore a blind evaluation.':'A new success contributes one paired win. Check that the verifier also accepts the intermediate reasoning.'},
        {cells:['10 losses','Pass','Miss','−10'],code:`net = ${gains} - ${losses}`,why:'Look for regressions within topics. Average improvements can hide systematic losses on an important group.'},
        {cells:['150 shared','Miss','Miss','0'],code:`delta_pp = 100 * (${next} - ${base}) / ${n}`,why:`Across ${n} families the net difference is +${delta.toFixed(2)} percentage points. `+(alt?'Keep the baseline and obtain a fresh test.':'Check uncertainty, costs and the fixed-generator control before promoting.')}
      ]
    };
  }
};
