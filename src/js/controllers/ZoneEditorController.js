import { WorldZone } from '../models/WorldZone.js';
export class ZoneEditorController {
 constructor({apiUrl,view,onChange}) { this.apiUrl=apiUrl;this.view=view;this.onChange=onChange;this.zones=[];this.pointA=null;this.pointB=null;this.enabled=false;this.view.onDelete=id=>this.remove(id).catch(e=>alert(e.message)); }
 setZones(zones){this.zones=zones.map(zone=>new WorldZone(zone));this.draw();}
 toggle(){this.enabled=!this.enabled;return this.enabled;}
 mark(point,isPointB=false){if(isPointB)this.pointB=point;else this.pointA=point;this.draw();return this.selection();}
 selection(){if(!this.pointA||!this.pointB)return null;return new WorldZone({nome:'Seleção',tipo:'build',minX:Math.min(this.pointA.x,this.pointB.x),minY:Math.min(this.pointA.y,this.pointB.y),minZ:Math.min(this.pointA.z,this.pointB.z),maxX:Math.max(this.pointA.x,this.pointB.x),maxY:Math.max(this.pointA.y,this.pointB.y),maxZ:Math.max(this.pointA.z,this.pointB.z)});}
 draw(){this.view.render(this.zones,this.selection());}
 async save(data){const zone=await this.request('POST',{...this.selection(),...data});this.zones.push(new WorldZone(zone));this.onChange(this.zones);this.pointA=this.pointB=null;this.draw();}
 async remove(id){await this.request('DELETE',{id});this.zones=this.zones.filter(zone=>zone.id!==id);this.onChange(this.zones);this.draw();}
 async request(method,body){const response=await fetch(this.apiUrl,{method,credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await response.json();if(!response.ok||!data.success)throw new Error(data.message||'Falha nas zonas.');return data.zone;}
}
