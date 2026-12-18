// Preserve full sub-pixel precision. Cache exact numeric values, so only
// unchanged SVG attributes are skipped (no throttling or visual quantization).
export function updateDepthConnector(record,camera,size,compact,point) {
  const {item,line,dot}=record;
  if(!line || !dot)return 0;
  point.set(...item.position).project(camera);
  // A title can outlive its star on screen. Freeze its last visible leader
  // instead of projecting through the camera and across the whole viewport.
  if (record.keepInView && !(Math.abs(point.x) <= 1 &&
      Math.abs(point.y) <= 1 && Math.abs(point.z) <= 1)) return 0;
  const x=(point.x+1)*size.width/2-item.labelPlacement.x;
  const y=(1-point.y)*size.height/2-item.labelPlacement.y;
  const width=compact?156:198,height=compact?72:82;
  const x2=x<width/2?0:width, y2=Math.max(0,Math.min(height,y));
  const previous=record.previous || (record.previous={});
  let writes=0;
  if(x!==previous.x){
    line.setAttribute('x1',x);dot.setAttribute('cx',x);writes+=2;previous.x=x;
  }
  if(y!==previous.y){
    line.setAttribute('y1',y);dot.setAttribute('cy',y);writes+=2;previous.y=y;
  }
  if(x2!==previous.x2){
    line.setAttribute('x2',x2);writes++;previous.x2=x2;
    // The title hangs from the side its star is on, so the leader never
    // crosses the words it points at. The side is an attribute, not a class:
    // React rewrites the whole class list when a title starts to fade and
    // would drop it, flipping the words to the other edge mid-fade.
    line.ownerSVGElement?.nextElementSibling?.setAttribute('data-side',x2>0?'right':'left');
  }
  if(y2!==previous.y2){line.setAttribute('y2',y2);writes++;previous.y2=y2;}
  return writes;
}
