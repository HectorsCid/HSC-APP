// Arkema Forane saturation charts, psig at standard atmospheric pressure.
// Samples every 2 °F from -10 through 150 °F; entirely above vacuum.
(function(root){
  const tables={'R-134a':[1.9,2.8,3.6,4.6,5.5,6.5,7.5,8.5,9.6,10.8,11.9,13.1,14.4,15.7,17,18.4,19.9,21.3,22.9,24.5,26.1,27.8,29.5,31.3,33.1,35,37,39,41.1,43.2,45.4,47.7,50,52.4,54.9,57.4,60,62.7,65.4,68.2,71.1,74.1,77.1,80.2,83.4,86.7,90,93.5,97,100.6,104.3,108.1,112,115.9,120,124.2,128.4,132.8,137.2,141.7,146.4,151.1,156,160.9,166,171.2,176.5,181.8,187.4,193,198.7,204.6,210.6,216.7,222.9,229.2,235.7,242.3,249.1,255.9,262.9],'R-22':[16.5,17.9,19.4,20.9,22.4,24,25.7,27.4,29.2,31,32.8,34.8,36.8,38.8,40.9,43.1,45.3,47.6,50,52.4,55,57.5,60.2,62.9,65.7,68.6,71.5,74.5,77.6,80.8,84.1,87.4,90.8,94.4,98,101.6,105.4,109.3,113.2,117.3,121.4,125.7,130,134.5,139,143.6,148.4,153.2,158.2,163.2,168.4,173.7,179.1,184.6,190.2,195.9,201.8,207.7,213.8,220,226.4,232.8,239.4,246.1,253,260,267.1,274.3,281.7,289.2,296.9,304.7,312.6,320.7,329,337.4,345.9,354.6,363.5,372.5,381.7]};
  function limits(gas,reverse){
    const a=tables[gas];return reverse?[(-10-32)*5/9,(150-32)*5/9]:[a[0],a.at(-1)];
  }
  function convert(gas,reverse,value){
    const a=tables[gas];if(!a||!Number.isFinite(value))return null;
    const [lo,hi]=limits(gas,reverse);if(value<lo||value>hi)return null;
    if(reverse){const pos=Math.min(80,Math.max(0,(value*9/5+42)/2)),i=Math.min(79,Math.floor(pos));return a[i]+(pos-i)*(a[i+1]-a[i]);}
    const i=Math.max(0,a.findIndex(p=>p>=value)-1);return (-42+2*(i+(value-a[i])/(a[i+1]-a[i])))*5/9;
  }
  root.HscPT={convert,limits};
})(typeof window==='undefined'?module.exports:window);
