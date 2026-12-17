const { detectAI } = require("../detect.js");
const zlib = require("zlib");
const fs = require("fs");

function crc32(buf){let c,crc=0xffffffff;for(let n=0;n<buf.length;n++){c=(crc^buf[n])&0xff;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;crc=(crc>>>8)^c;}return (crc^0xffffffff)>>>0;}
function chunk(type,data){const len=Buffer.alloc(4);len.writeUInt32BE(data.length);const td=Buffer.concat([Buffer.from(type),data]);const crc=Buffer.alloc(4);crc.writeUInt32BE(crc32(td));return Buffer.concat([len,td,crc]);}
function png(extra=[]){const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(64,0);ihdr.writeUInt32BE(64,4);ihdr[8]=8;ihdr[9]=2;
 const raw=Buffer.alloc(64*(1+64*3),0x80);
 return Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),chunk("IHDR",ihdr),...extra,chunk("IDAT",zlib.deflateSync(raw)),chunk("IEND",Buffer.alloc(0))]);}
function seg(marker,data){const h=Buffer.from([0xff,marker,0,0]);h.writeUInt16BE(data.length+2,2);return Buffer.concat([h,data]);}
function jpeg(app1=[]){return Buffer.concat([Buffer.from([0xff,0xd8]),...app1,seg(0xdb,Buffer.alloc(65)),seg(0xda,Buffer.from([1,1,0,0,63,0])),Buffer.from("scan data Midjourney-in-pixels-should-not-count"),Buffer.from([0xff,0xd9])]);}
const NUL = String.fromCharCode(0);
const xmp=(body)=>seg(0xe1,Buffer.concat([Buffer.from("http://ns.adobe.com/xap/1.0/"+NUL),Buffer.from('<x:xmpmeta><rdf:RDF><rdf:Description '+body+'/></rdf:RDF></x:xmpmeta>')]));
const DS = 'Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"';

const samples = {
 "PNG tEXt parameters (A1111)": [png([chunk("tEXt",Buffer.from("parameters"+NUL+"a cat, Steps: 20, Sampler: Euler a, CFG scale: 7, Seed: 1"))]), true, ".png"],
 "JPEG XMP DigitalSourceType trainedAlgorithmicMedia": [jpeg([xmp(DS)]), true, ".jpg"],
 "Clean PNG": [png(), false, ".png"],
 "Clean PNG with Software=Adobe Photoshop": [png([chunk("tEXt",Buffer.from("Software"+NUL+"Adobe Photoshop 25.0"))]), false, ".png"],
 "JPEG Adobe Photoshop APP1 Exif only": [jpeg([seg(0xe1,Buffer.from("Exif"+NUL+NUL+"MM"+NUL+"*Adobe Photoshop CC 2024"))]), false, ".jpg"],
 "JPEG Midjourney only in scan data": [jpeg([]), false, ".jpg"],
 "PNG iTXt XMP with Firefly": [png([chunk("iTXt",Buffer.concat([Buffer.from("XML:com.adobe.xmp"+NUL+NUL+NUL+NUL+NUL),Buffer.from("<x:xmpmeta>Adobe Firefly</x:xmpmeta>")]))]), true, ".png"],
 "PNG zTXt parameters compressed": [png([chunk("zTXt",Buffer.concat([Buffer.from("parameters"+NUL+NUL),zlib.deflateSync(Buffer.from("x, Steps: 30"))]))]), true, ".png"],
 "PNG ComfyUI prompt": [png([chunk("tEXt",Buffer.from("prompt"+NUL+'{"3": {"class_type": "KSampler", "inputs": {}}}'))]), true, ".png"],
 "JPEG C2PA jumb generic (camera provenance)": [jpeg([seg(0xeb,Buffer.from("JP..jumb....jumdc2pa..c2pa.claim"))]), false, ".jpg"],
 "JPEG C2PA jumb with trainedAlgorithmicMedia": [jpeg([seg(0xeb,Buffer.from("JP..jumb....jumdc2pa..c2pa.claim http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"))]), true, ".jpg"],
 "PNG NovelAI Software": [png([chunk("tEXt",Buffer.from("Software"+NUL+"NovelAI"))]), true, ".png"],
};
(async()=>{let fail=0;fs.mkdirSync("samples",{recursive:true});let i=0;
 for(const [name,[buf,exp,ext]] of Object.entries(samples)){const r=await detectAI(new Uint8Array(buf));const ok=r.ai===exp;if(!ok)fail++;console.log((ok?"PASS":"FAIL"),"|",name,"| ai="+r.ai,"|",r.reasons.join("; "));
  fs.writeFileSync("samples/"+String(i++).padStart(2,"0")+ext,buf);}
 console.log(fail?fail+" FAILED":"ALL PASSED");})();
