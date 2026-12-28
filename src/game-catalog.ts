// Original motion games. Stable identifiers are shared by progression, workouts and reports.
export const MOTION_GAMES = [
 {id:'beacon',name:'Beacon Reach',icon:'🎯',tone:['#0ea5a4','#155e75'],blurb:'Reach glowing beacons and hold briefly.',how:'Move either hand into the glowing circle. Hold until it collects. Reach the next beacon before it expires.'},
 {id:'pulsepads',name:'Pulse Pads',icon:'🥊',tone:['#f97316','#9a3412'],blurb:'Alternate quick hand movements toward pads.',how:'Move a hand toward the illuminated pad with a comfortable quick movement. Alternate between sides. No contact or punching equipment is needed.'},
 {id:'levelline',name:'Level Line',icon:'⚖️',tone:['#6366f1','#312e81'],blurb:'Guide a marker with gentle side leans.',how:'With both feet comfortably planted, lean toward the highlighted zone. Keep the marker inside until it fills.'},
 {id:'echo',name:'Echo Grid',icon:'🧠',tone:['#a855f7','#581c87'],blurb:'Remember and repeat a hand-target sequence.',how:'Watch numbered tiles light up. Remember the order. During recall, touch each tile in the correct order.'},
 {id:'orbitbeat',name:'Orbit Beat',icon:'⏱️',tone:['#db2777','#831843'],blurb:'Time your hand movement to visual pulses.',how:'Wait until the shrinking ring reaches its center ring. Move a hand into the target during the timing window. No music is required.'},
 {id:'signal',name:'Signal Switch',icon:'🚦',tone:['#16a34a','#14532d'],blurb:'Stay clear on WAIT; reach on GO.',how:'Keep your hands outside the target while it says WAIT. When GO appears, reach the target before the window closes.'},
 {id:'twintrace',name:'Twin Trace',icon:'🤝',tone:['#0891b2','#164e63'],blurb:'Match both hands to two shapes at once.',how:'Place your left and right hands into their matching circles at the same time. Hold briefly to complete each pattern.'},
 {id:'motionmix',name:'Motion Mix',icon:'🌀',tone:['#f59e0b','#92400e'],blurb:'Follow changing whole-body movement cues.',how:'Follow the displayed cue: lean, return to neutral, raise hands, or make a comfortable shallow duck. Gentle practice avoids duck cues.'},
] as const;
export type MotionId=typeof MOTION_GAMES[number]['id'];
export type GameId='run'|'slice'|MotionId;
export const GAME_NAMES:Record<GameId,string>={run:'Run',slice:'Slice',...Object.fromEntries(MOTION_GAMES.map(g=>[g.id,g.name]))} as Record<GameId,string>;
export const GAME_IDS=Object.keys(GAME_NAMES) as GameId[];
export const isGameId=(v:unknown):v is GameId=>typeof v==='string'&&Object.hasOwn(GAME_NAMES,v);
