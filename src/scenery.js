// Small integer spans keep the silhouettes crisp, even at fractional display scales.
export function paintScene(canvas, id) {
  canvas.width = 96;
  canvas.height = 132;
  const ctx = canvas.getContext('2d');
  let seed = 2166136261;
  for (let i = 0; i < id.length; i++) seed = Math.imul(seed ^ id.charCodeAt(i), 16777619);
  const rand = n => {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    return Math.floor((seed >>> 0) / 4294967296 * n);
  };
  const theme = rand(6);
  const ink = c => { ctx.fillStyle = '#' + c; };
  const rect = (x, y, w = 1, h = 1) => ctx.fillRect(x | 0, y | 0, w | 0, h | 0);
  function oval(x, y, w, h = w) {
    for (let i = -h; i <= h; i++) {
      const r = Math.round(w * Math.sqrt(1 - i * i / (h * h + 0.5)));
      rect(x - r, y + i, 2 * r + 1);
    }
  }
  function stroke(x, y, u, v, w = 1) {
    const n = Math.max(Math.abs(x-u), Math.abs(y-v), 1);
    for (let i = 0; i <= n; i++) rect(x + (u-x)*i/n, y + (v-y)*i/n, w, w);
  }
  function sky(top, mid, low, level = 74) {
    const gradient = ctx.createLinearGradient(0, 0, 0, level);
    gradient.addColorStop(0, '#' + top);
    gradient.addColorStop(0.58, '#' + mid);
    gradient.addColorStop(1, '#' + low);
    ctx.fillStyle = gradient;
    rect(0, 0, 96, 132);
  }
  function stars(n, y) {
    ink('fffae2');
    for (let i=0; i<n; i++) {
      const x = rand(96), v = rand(y);
      rect(x,v);
      if (!rand(12)) { rect(x-1,v,3); rect(x,v-2,1,5); }
    }
  }
  function cloud(y, shade, light) {
    const x = rand(128)-16;
    ink(shade); rect(x-21,y,42,2);
    ink(light);
    for (let j=0;j<5;j++) {
      const h = 1+rand(4);
      rect(x-16+6*j,y-h,7+rand(7),h+1);
    }
    rect(x+21,y,rand(9)); rect(x-27,y+3,7);
  }
  function moon(x, y, r, c, rim) {
    ink(rim); oval(x,y,r+2);
    ink(c); oval(x,y,r);
  }
  function water(y,x,dark,base,glint) {
    ink(base); rect(0,y,96,132-y);
    for (let i=0;i<105;i++) {
      const k=rand(38);
      ink(i%3 ? dark : glint);
      rect(i%3 ? rand(96) : x+rand(10+(k>>1))-7-(k>>2), y+k, 1+rand(10));
    }
  }
  function ridge(y, height, c) {
    ink(c);
    for(let x=0,k=rand(height),next=rand(height);x<96;x++) {
      if (x%12===0) { k=next; next=rand(height); }
      const a=y-k-(next-k)*(x%12)/12;
      rect(x,a,1,134-a);
    }
  }
  function pine(x,y,h,c) {
    ink(c); rect(x,y-h,1,h);
    for (let j=1; j<h-2; j++) {
      const width=(j*0.22+(j%5)*0.45)|0;
      rect(x-width,y-h+j,width*2+1);
    }
  }
  const flip=rand(2);
  if (flip) { ctx.translate(96,0);ctx.scale(-1,1); }
  const sx=52+rand(19), sy=31+rand(12);
  if (theme===0) {
    // Sunset above the train tracks.
    sky('382366','ee557c','ffba68');
    stars(27,23);
    moon(sx,sy,15,'fff6ac','ffad66');
    ink('ffac67');
    for(let j=0;j<4;j++) rect(sx-16,sy+3+j*3,33,j>1?2:1);
    for(let j=0;j<4;j++) cloud(33+rand(17),'e77483','ffb679');
    for (let z=0;z<3;z++) {
      for(let x=-3;x<96;) {
        const w=6+rand(7)+3*z, y=46+z*16+rand(21);
        ink(['ab4f73','54295c','211937'][z]);
        rect(x,y,w,132-y); rect(x+2,y-3,w-5,3);
        if(rand(3)===0) rect(x+3,y-11,1,10);
        ink(['df7181','803b73','42346d'][z]);rect(x,y,2,132-y);
        ink(z===1?'feae67':'ffdf8b');
        for(let j=y+3;j<101;j+=4)
          for(let u=x+3;u<x+w-1;u+=4) if(!rand(3))rect(u,j,2,2);
        x+=w;
      }
    }
    const x=12+rand(17);
    ink('1b142f');rect(x,23,3,105);
    for(let i=0;i<2;i++){
      const y=28+i*7;
      rect(x-6,y,15,2);rect(x-4,y-2,2,3);rect(x+5,y-2,2,3);
      for(let j=0;j<96;j++) rect(j,y-2+(j-x)*0.32-(j-x)**2/215);
    }
    rect(0,96,96,3);
    for(let j=2;j<96;j+=12) rect(j,98,2,19);
    rect(0,114,96,18);
  } else if (theme===1) {
    // Pink cherry blossoms on the cliff.
    sky('5560af','ed99b5','ffdcaf');
    moon(sx,sy,10,'fffaca','ffd2ae');
    for(let j=0;j<5;j++)cloud(38+rand(19),'f4b8c5','ffdfc6');
    ridge(80,24,'b37ea8');
    ridge(85,15,'835992');
    for(let layer=0;layer<2;layer++){
      ink(layer?'cf9ec9':'fff2e0');
      for(let x=-4;x<110;x+=11)oval(x,75+layer*8+rand(4),11,4+rand(5));
      rect(0,78+layer*8,96,54);
    }
    ridge(100,13,'493367');
    const x=17+rand(12);
    ink('42203e');stroke(x-9,95,x,68,8);stroke(x,69,x-6,49,6);
    stroke(x,69,x+20,54,4);stroke(x+20,54,x+28,44,2);
    stroke(x+17,57,x+36,55,2);stroke(x-3,55,x-23,44,4);
    stroke(x-4,52,x+3,29,3);stroke(x-1,45,x+16,37,2);
    ink('944465');stroke(x,75,x-5,91,2);stroke(x+4,66,x+16,55);
    for (const [u,v] of [[-19,41],[-6,35],[8,31],[18,38],[32,47],[-17,27],[-3,20],[8,23]]) {
      for(let i=0;i<6;i++){
        const a=x+u+rand(12)-6,b=v+rand(9)-4;
        ink('b5396a');oval(a,b+4,8,5);
        ink('f66991');oval(a,b,9,6);
        ink('ffb4bc');oval(a+1,b-3,7,4);
        ink('ffe1cc');rect(a+2,b-6,4,2);rect(a-3,b-4,2);
      }
    }
    for(let j=0;j<56;j++){
      ink(j%2?'ff96ad':'ffe9cf');rect(rand(96),20+rand(76),2);
    }
  } else if (theme===2) {
    // Alpine sunset reflected in an icy lake.
    sky('255caa','6bc8e0','ffeabc');
    moon(sx+4,25+rand(9),9,'fffccc','fff1bd');
    for(let i=0;i<4;i++)cloud(22+rand(21),'a7e1ee','fcfff3');
    ridge(73,27,'7098c5');
    for (const [cx,cy] of [[72,40],[20,39],[37+rand(12),21+rand(9)]]) {
      for(let y=0;y<73-cy;y++){
        const left=cx-y*.90-rand(2),right=cx+y*.87+rand(2);
        const edge=cx-y*.15+Math.sin(y/4)*2;
        ink('415c9b');rect(left,y+cy,right-left+1);
        ink('a4cbed');rect(edge,y+cy,right-edge+1);
        ink('7599d2');rect(left,y+cy,Math.max(0,edge-left-Math.max(0,y-13)*.4));
        ink('fffdeb');rect(edge,y+cy,Math.max(0,right-edge-Math.max(0,y-15)*1.5));
        rect(right-y*.21,cy+y,1+rand(3));rect(edge+y*.36,cy+y,1+rand(3));
        ink('e5f6fc');rect(left,y+cy,1+rand(4));rect(cx-y*.58,cy+y,1+rand(3));
      }
    }
    ridge(76,9,'365b80');
    water(75,sx,'388fbc','6dcedf','fffac7');
    for(let x=0;x<96;x+=4)if(x<26||x>71)pine(x,79,6+rand(13),'1b4763');
    ridge(113,17,'16334d');
    for(const x of [2,11,20,84,92])pine(x,109,20+rand(33),'132941');
  } else if (theme===3) {
    // Striped coastal light and a tiny sloop.
    sky('1566af','50c9eb','ffeecc');
    moon(sx,23+rand(10),8,'fffcdc','ffe6a6');
    for(let j=0;j<6;j++)cloud(32+rand(27),'addfed','ffffec');
    ridge(75,12,'559cbe');
    water(71,sx,'1172ac','26b5c8','fff4bf');
    ink('243d57');
    for(let x=0;x<57;x++)rect(x,65+x*.49+rand(3),1,70);
    ink('59936c');
    for(let x=0;x<52;x++)rect(x,64+x*.32+rand(3),1,4);
    const x=22+rand(10);
    for(let j=0;j<43;j++){
      const w=4+(j>>3),stripe=j%18<8;
      ink(stripe?'a62f48':'779bb1');rect(x-w,31+j,w*2+1);
      ink(stripe?'ff4642':'fff7dc');rect(x-w+4,31+j,w*2-3);
    }
    ink('203457');rect(x-7,29,15,3);rect(x-4,20,9,10);rect(x,12,1,6);
    for(let j=0;j<6;j++)rect(x-j,15+j,2*j+1);
    rect(x-1,42,2,4);rect(x-1,60,2,4);
    ink('ffdb74');rect(x-2,22,5,6);ink('fffbe2');rect(x,22,3,5);
    const u=62+rand(17);
    ink('fffbe8');for(let j=0;j<13;j++)rect(u-j*.7,62+j,j*.7+1);
    ink('ffd081');for(let j=0;j<10;j++)rect(u+2,65+j,j*.5+1);
    ink('283452');rect(u-9,76,18,2);rect(u-7,78,13);
    for(let j=0;j<3;j++){
      const a=45+rand(33),b=37+rand(15);
      stroke(a,b,a+3,b+2);stroke(a+3,b+2,a+6,b);
    }
    ridge(117,16,'16304a');
  } else if (theme===4) {
    sky('0e123f','3f2581','de699b',102);
    stars(113,86);
    ink('fbd1fd');
    stroke(4,35,20,21);stroke(10,31,22,21);
    const x=43+rand(12),y=39+rand(11);
    function rings(front){
      for(let i=-44;i<=44;i++){
        const v=Math.sqrt(1-i*i/1936)*10;
        ink('e9a6f2');rect(x+i,y-i*.35+v*front,1,3);
        ink('ffe6be');rect(x+i,y-i*.35+v*front,1,1);
      }
    }
    rings(-1);
    for(let i=-20;i<=20;i++){
      const w=Math.round(Math.sqrt(400-i*i));
      for(let j=-w;j<=w;j++){
        const k=i+j*.25+Math.sin(j*.14);
        ink(j<-.65*w+2?'9f4ea4':k<-11?'ffedac':k<-5?'ffbf81':k<-2?'f79077':k<6?'ffd68e':k<11?'e86d8a':'c15f9b');
        rect(x+j,y+i);
      }
    }
    rings(1);
    moon(78,20,4,'f8d1bb','bd6eb7');
    ridge(101,22,'713387');ridge(115,27,'391d5f');ridge(119,18,'18163d');
  } else {
    sky('863570','fd8861','ffdb7d');
    moon(sx,sy,18,'fff6a7','ffce60');
    for(let j=0;j<3;j++)cloud(37+rand(18),'fa9271','ffb865');
    ink('bc5148');
    for(let x=0;x<96;x+=17){
      const v=53+rand(17),w=6+rand(8);
      rect(x,v,w,45);rect(x-2,v+6,w+4,43);rect(x-6,v+13,w+12,39);
    }
    for(let j=0;j<4;j++){
      ink(['ffb557','e46c40','9a3940','572340'][j]);
      const phase=rand(8);
      for(let i=0;i<96;i++)rect(i,70+10*j+Math.sin(i*.056+phase)*7,1,78);
    }
    for(const [x,y,h] of [[76,89,18],[17+rand(19),99,44+rand(11)]]){
      const w=h<25?3:6;
      ink('351e3b');rect(x,y-h,w,h+2);rect(x+1,y-h-2,w-2,2);
      for(const side of [-1,1]){
        const a=x+side*w*2,b=y-(side===1?.52:.38)*h;
        rect(Math.min(a,x),b,w*3,w-1);rect(a,b-w*3,w,w*3);rect(a+1,b-w*3-1,w-2);
      }
      ink('f38a58');rect(x+w-1,y-h+1,1,h-4);
    }
    ridge(119,16,'2e1732');
  }
  ctx.setTransform(1,0,0,1,0,0);
}
