import { deflateSync } from 'node:zlib';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve,dirname } from 'node:path';
function crc32(buf){let c=0xffffffff;for(const b of buf){c^=b;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;}
function chunk(type,data){let t=Buffer.from(type),n=Buffer.alloc(4),c=Buffer.alloc(4);n.writeUInt32BE(data.length);c.writeUInt32BE(crc32(Buffer.concat([t,data])));return Buffer.concat([n,t,data,c]);}
export function icon(size){
  let raw=Buffer.alloc((size*3+1)*size);
  const segments=[[.23,.68,.39,.50],[.39,.50,.52,.58],[.52,.58,.76,.31]];
  function distance(x,y,[a,b,c,d]){let u=Math.max(0,Math.min(1,((x-a)*(c-a)+(y-b)*(d-b))/((c-a)**2+(d-b)**2)));return Math.hypot(x-a-u*(c-a),y-b-u*(d-b));}
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    let xx=x/size,yy=y/size,i=y*(size*3+1)+1+x*3;
    let grid=(Math.abs((xx*8)%1)<.018||Math.abs((yy*8)%1)<.018)&&xx>.17&&xx<.83&&yy>.2&&yy<.8;
    let line=segments.some(s=>distance(xx,yy,s)<.021);
    let rgb=line?[86,213,193]:grid?[40,64,74]:[16,25,35];
    raw[i]=rgb[0];raw[i+1]=rgb[1];raw[i+2]=rgb[2];
  }
  let hdr=Buffer.alloc(13);hdr.writeUInt32BE(size,0);hdr.writeUInt32BE(size,4);hdr[8]=8;hdr[9]=2;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',hdr),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
export async function writeIcons(){let dir=resolve(dirname(fileURLToPath(import.meta.url)),'../public');for(let n of [192,512])await writeFile(resolve(dir,'icon-'+n+'.png'),icon(n));}
