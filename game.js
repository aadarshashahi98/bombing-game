/*
 * game.js - Zet Bomber (pure JavaScript)
 * Uses the original game.html and game.css unchanged. The only added CSS is
 * the banner stylesheet injected by buildBanner() for the start screen
 * (character picker + high score) and the game-over / play-again screen.
 *
 * Performance: every DOM write (position, class, opacity, title) is guarded
 * by a cached value so unchanged values never trigger a style recalculation.
 */
(function () {
	'use strict';

	var Game = window.Game = {
		CFG: {
			playerSpeed: 210,
			arrowSpeed: 470,
			arrowCooldown: 170,
			fireAnim: 300,
			alienSpeed: 70,
			alienHp: 3,
			maxWave: 3,
			bombInterval: 2200,
			bombSpeedMin: 25,
			bombSpeedMax: 50,
			gravity: 110,
			hazardInterval: 6500,
			invulnerable: 2200,
			hitAnim: 400,
			deathPause: 1450,
			explosionMs: 650
		},

		state: {
			running: false,
			over: false,
			score: 0,
			lives: 3,
			wave: 1,
			zetHp: 3,
			high: 0,
			width: 0,
			height: 0,
			scale: 1,
			groundY: 0,
			lastTime: 0,
			shootTimer: 0,
			respawnTimer: 0,
			pendingOver: false,
			lastTitle: -1,
			lastLives: -1,
			lastScoreText: ''
		},

		player: { el: null, x: 0, y: 0, dir: 'down', moving: false, alive: true, fire: 0, hit: 0, invuln: 0, cls: '', op: '' },
		alien: { el: null, x: 0, y: 0, dir: 1, bob: 0, alive: true, hp: 3, respawn: 0, flash: 0 },

		arrows: [], bombs: [], explosions: [], hazards: [], trees: [],
		keys: Object.create(null),
		dom: {},
		highKey: 'zetBomberHighScore',
		selected: 0,

		rand: function (a, b) { return a + Math.random() * (b - a); },
		randInt: function (a, b) { return Math.floor(this.rand(a, b + 1)); },
		clamp: function (v, a, b) { return v < a ? a : (v > b ? b : v); },
		overlap: function (a, b) {
			return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
		},
		make: function (className) {
			var el = document.createElement('div');
			el.className = className;
			el._cls = className;
			document.body.appendChild(el);
			return el;
		},
		/* Only touch the style when the rounded position actually changes. */
		place: function (el, x, y) {
			x = Math.round(x);
			y = Math.round(y);
			if (el._px === x && el._py === y) return;
			el._px = x;
			el._py = y;
			el.style.left = x + 'px';
			el.style.top = y + 'px';
		},
		setClass: function (el, cls) {
			if (el._cls === cls) return;
			el._cls = cls;
			el.className = cls;
		},
		playerRect: function () { return { x: this.player.x, y: this.player.y, w: 32, h: 46 }; },
		/* Only the lower legs collide with tree roots. */
		playerLegRect: function (x, y) {
			x = x === undefined ? this.player.x : x;
			y = y === undefined ? this.player.y : y;
			return { x: x + 6, y: y + 30, w: 20, h: 16 };
		},
		alienRect: function () { return { x: this.alien.x, y: this.alien.y, w: 86, h: 94 }; },
		bombRect: function (b) { return { x: b.x - 12, y: b.y - 18, w: 24, h: 36 }; },
		/* Swept rect covers the whole path the arrow travelled this frame. */
		arrowRect: function (a) {
			var top = Math.min(a.y, a.py === undefined ? a.y : a.py) - 18;
			var bottom = Math.max(a.y, a.py === undefined ? a.y : a.py) + 18;
			return { x: a.x - 12, y: top, w: 24, h: bottom - top };
		},
		hazardRect: function (h) { return { x: h.x + 6, y: h.y + 32, w: 32, h: 24 }; },
		/* Only the root/trunk is solid - the canopy can be walked behind. */
		treeRect: function (t) { return { x: t.x + 14, y: t.y + 34, w: 20, h: 26 }; },

		/* ------------------------------------------------------- high score */
		loadHigh: function () {
			try { return parseInt(localStorage.getItem(this.highKey), 10) || 0; } catch (e) { return 0; }
		},
		saveHigh: function (value) {
			try { localStorage.setItem(this.highKey, String(value)); } catch (e) { /* file:// fallback */ }
		},

		/* ------------------------------------------- banner (only new CSS) */
		buildBanner: function () {
			var css = document.createElement('style');
			css.textContent =
				'#start .banner-title{font-size:1.05em;letter-spacing:2px;}' +
				'#start .banner-sub{font-size:.5em;line-height:1.5;margin-top:8px;text-shadow:1px 1px 2px #000;}' +
				'#start .banner-best{font-size:.62em;color:#ffe27a;margin-top:8px;text-shadow:1px 1px 2px #000;}' +
				'#start .pick-title{font-size:.45em;color:#dff;letter-spacing:1px;margin-top:8px;}' +
				'#start .pick-row{display:flex;justify-content:center;gap:6px;margin:6px 0;}' +
				'#start .pick{width:64px;height:80px;border:3px solid #ffffff55;border-radius:8px;cursor:pointer;box-sizing:content-box;}' +
				'#start .pick.on{border-color:#ffe27a;box-shadow:0 0 12px #ffe27a;}' +
				'#start .pick i{display:block;width:32px;height:32px;margin:0 auto;background-repeat:no-repeat;}' +
				'#start .pick b{display:block;font-size:.28em;color:#fff;letter-spacing:0;line-height:1.3;}' +
				'@media(max-width:520px){#start .pick-row{gap:3px}#start .pick{width:clamp(38px,10vw,64px);height:60px}#start .pick b{font-size:.24em}}';
			document.head.appendChild(css);

			var d = this.dom.start;
			d.style.padding = '10px 4px';
			this.layoutBanner();
			this.showBanner('start');
		},
		layoutBanner: function () {
			var d = this.dom.start;
			if (!d) return;
			var w = Math.max(240, Math.min(this.state.width - 16, 520));
			d.style.width = w + 'px';
			d.style.marginLeft = (-w / 2) + 'px';
			d.style.fontSize = this.state.width < 520 ? '1.1em' : '1.6em';
		},
		showBanner: function (mode, won) {
			var s = this.state, d = this.dom.start, i, picks = '';
			var names = ['KNIGHT', 'RANGER', 'MAGE', 'ROGUE', 'PALADIN'];
			if (mode === 'start') {
				for (i = 0; i < 5; i++) {
					picks += '<div class="pick' + (i === this.selected ? ' on' : '') + '" data-i="' + i + '">' +
						'<i></i><i></i><b>' + names[i] + '</b></div>';
				}
				d.innerHTML = '<div class="banner-title">ZET BOMBER</div>' +
					'<div class="pick-title">1. CHOOSE YOUR CHARACTER</div>' +
					'<div class="pick-row">' + picks + '</div>' +
					'<div class="banner-best">HIGH SCORE: ' + s.high + '</div>' +
					'<div class="banner-sub">CLICK A CHARACTER OR PRESS 1-5<br>THEN CLICK HERE / PRESS ENTER TO START<br>ARROWS / WASD = MOVE &nbsp;&nbsp; SPACE = ARROW</div>';
				this.paintPicks();
			} else {
				d.innerHTML = '<div class="banner-title">' + (won ? 'YOU WIN!' : 'GAME OVER') + '</div>' +
					'<div class="banner-sub">SCORE: ' + s.score + '<br>BEST: ' + s.high + '</div>' +
					'<div class="banner-best">CLICK TO PLAY AGAIN</div>';
			}
			d.style.display = 'block';
		},
		paintPicks: function () {
			var nodes = this.dom.start.querySelectorAll('.pick'), i, halves;
			for (i = 0; i < nodes.length; i++) {
				halves = nodes[i].querySelectorAll('i');
				halves[0].style.backgroundImage = 'url(images/head' + i + '.png)';
				halves[0].style.backgroundPosition = '0 -64px';
				halves[1].style.backgroundImage = 'url(images/body' + i + '.png)';
				halves[1].style.backgroundPosition = '-64px 0px';
			}
		},
		selectCharacter: function (i) {
			if (this.state.running || i < 0 || i > 4) return;
			this.selected = i;
			this.dom.head.style.backgroundImage = 'url(images/head' + i + '.png)';
			this.dom.body.style.backgroundImage = 'url(images/body' + i + '.png)';
			var nodes = this.dom.start.querySelectorAll('.pick'), j;
			for (j = 0; j < nodes.length; j++) nodes[j].className = 'pick' + (j === i ? ' on' : '');
		},
		hideBanner: function () { this.dom.start.style.display = 'none'; },

		/* ------------------------------------------------------------ setup */
		init: function () {
			var d = this.dom, self = this;
			var meta = document.querySelector('meta[name="viewport"]');
			if (!meta) { meta = document.createElement('meta'); meta.name = 'viewport'; document.head.appendChild(meta); }
			meta.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover');
			document.body.style.touchAction = 'none';
			document.body.style.overscrollBehavior = 'none';
			document.body.style.userSelect = 'none';
			d.start = document.getElementById('start');
			d.player = document.getElementById('player');
			d.alien = document.getElementById('alien');
			d.bomb = document.getElementById('bomb');
			d.head = d.player.querySelector('.head');
			d.body = d.player.querySelector('.body');
			d.health = document.querySelectorAll('.health li');

			/* Live score readout - inline styles only, game.css stays untouched. */
			d.score = document.createElement('div');
			d.score.id = 'liveScore';
			d.score.style.cssText = 'position:absolute;left:16px;top:6px;font:700 20px/1.2 sans-serif;color:#ffe27a;text-shadow:1px 1px 2px #000;z-index:1001;white-space:nowrap;';
			document.querySelector('.hud').appendChild(d.score);

			this.state.high = this.loadHigh();
			d.bomb.style.display = 'none';
			this.player.el = d.player;
			d.player.style.zIndex = '2';
			this.alien.el = d.alien;

			this.resize();
			this.buildBanner();
			this.selectCharacter(0);
			this.buildTouch();
			this.resetWorld();

			document.addEventListener('keydown', function (e) {
				var k = e.key.toLowerCase();
				self.keys[k] = true;
				if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'w', 'a', 's', 'd'].indexOf(k) >= 0) e.preventDefault();
				if (!self.state.running && k >= '1' && k <= '5') self.selectCharacter(parseInt(k, 10) - 1);
				if (!self.state.running && !e.repeat && (k === 'arrowleft' || k === 'arrowright')) {
					self.selectCharacter((self.selected + (k === 'arrowright' ? 1 : 4)) % 5);
				}
				if (k === ' ' && !e.repeat) self.shoot();
				if (k === 'enter' && !self.state.running) self.startGame();
			});
			document.addEventListener('keyup', function (e) { self.keys[e.key.toLowerCase()] = false; });
			var clearKeys = function () { for (var k in self.keys) self.keys[k] = false; };
			window.addEventListener('blur', clearKeys);
			document.addEventListener('visibilitychange', function () { if (document.hidden) clearKeys(); });
			window.addEventListener('resize', function () { self.resize(); });

			d.start.addEventListener('click', function (e) {
				var t = e.target;
				while (t && t !== d.start) {
					if (t.className && String(t.className).indexOf('pick') >= 0) {
						self.selectCharacter(parseInt(t.getAttribute('data-i'), 10));
						return;
					}
					t = t.parentNode;
				}
				self.startGame();
			});

			this.state.lastTime = performance.now();
			window.requestAnimationFrame(function (t) { self.loop(t); });
		},

		/* Touch controls for phones/tablets; keyboard stays available. */
		buildTouch: function () {
			var touch = 'ontouchstart' in window ||
				(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
			if (!touch) return;
			var self = this, size = Math.round(this.clamp(46 * this.state.scale, 42, 66));
			var wrap = document.createElement('div');
			wrap.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:' + (size * 3 + 24) + 'px;z-index:900;pointer-events:none;display:none;';

			var pad = document.createElement('div');
			pad.style.cssText = 'position:absolute;left:12px;bottom:12px;width:' + (size * 3) + 'px;height:' + (size * 3) + 'px;pointer-events:auto;';
			function button(label, key, left, top, w, h, fire) {
				var b = document.createElement('button');
				b.type = 'button';
				b.textContent = label;
				b.style.cssText = 'position:absolute;left:' + left + 'px;top:' + top + 'px;width:' + w + 'px;height:' + h +
					'px;border:2px solid #ffe27a99;background:#0009;color:#fff;border-radius:10px;' +
					'font:700 ' + Math.round(size * 0.38) + 'px sans-serif;touch-action:none;user-select:none;-webkit-user-select:none;';
				var clear = function () { if (key) self.keys[key] = false; };
				b.addEventListener('pointerdown', function (e) {
					e.preventDefault();
					try { if (b.setPointerCapture) b.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointers */ }
					if (fire) self.shoot(); else self.keys[key] = true;
				});
				b.addEventListener('pointerup', clear);
				b.addEventListener('pointercancel', clear);
				b.addEventListener('lostpointercapture', clear);
				return b;
			}
			pad.appendChild(button('▲', 'arrowup', size, 0, size, size));
			pad.appendChild(button('◀', 'arrowleft', 0, size, size, size));
			pad.appendChild(button('▼', 'arrowdown', size, size * 2, size, size));
			pad.appendChild(button('▶', 'arrowright', size * 2, size, size, size));
			wrap.appendChild(pad);

			var fs = Math.round(size * 1.7);
			var fire = button('FIRE', '', 0, 12, fs, fs, true);
			fire.style.left = 'auto';
			fire.style.right = '12px';
			wrap.appendChild(fire);
			document.body.appendChild(wrap);
			this.dom.touch = wrap;
		},

		resize: function () {
			var s = this.state;
			s.width = window.innerWidth;
			s.height = window.innerHeight;
			s.scale = this.clamp(s.height / 530, 0.6, 2.2);
			s.groundY = Math.round(s.height * 0.7);
			this.layoutBanner();
			this.player.x = this.clamp(this.player.x, 0, s.width - 32);
			this.player.y = this.clamp(this.player.y, s.groundY, s.height - 46);
			this.alien.x = this.clamp(this.alien.x, 0, s.width - 86);
			var minY = s.groundY + 12, maxY = Math.max(minY, s.height - 60);
			for (var i = 0; i < this.trees.length; i++) {
				this.trees[i].x = this.clamp(this.trees[i].x, 0, s.width - 48);
				this.trees[i].y = Math.round(minY + this.trees[i].depth * (maxY - minY));
				this.place(this.trees[i].el, this.trees[i].x, this.trees[i].y);
			}
		},

		resetWorld: function () {
			var s = this.state, p = this.player, a = this.alien, i;
			var all = [this.arrows, this.bombs, this.explosions, this.hazards, this.trees];
			for (i = 0; i < all.length; i++) {
				while (all[i].length) all[i].pop().el.remove();
			}

			s.score = 0;
			s.lives = 3;
			s.wave = 1;
			s.zetHp = this.CFG.alienHp;
			s.over = false;
			s.pendingOver = false;
			s.shootTimer = 0;
			s.respawnTimer = 0;
			s.bombTimer = this.CFG.bombInterval;
			s.hazardTimer = this.CFG.hazardInterval * 0.5;
			s.lastTitle = -1;
			s.lastLives = -1;
			s.lastScoreText = '';

			p.x = Math.round(s.width / 2 - 16);
			p.y = Math.round(Math.min(s.height * 0.88, s.groundY + 110));
			p.dir = 'down';
			p.moving = false;
			p.alive = true;
			p.fire = 0;
			p.hit = 0;
			p.invuln = 900;
			this.setClass(p.el, 'character stand down');
			p.el._z = '2';
			p.el.style.zIndex = '2';
			p.el.style.opacity = '1';
			p.op = '1';
			this.place(p.el, p.x, p.y);
			this.spawnTrees();

			a.x = Math.round(s.width / 2 - 43);
			a.y = Math.round(s.height * 0.15);
			a.dir = 1;
			a.bob = 0;
			a.alive = true;
			a.hp = this.CFG.alienHp;
			a.respawn = 0;
			a.flash = 0;
			this.setClass(a.el, 'alien');
			a.el.style.filter = '';
			this.place(a.el, a.x, a.y);
			this.updateHUD();
		},

		startGame: function () {
			var k;
			for (k in this.keys) this.keys[k] = false;
			this.resetWorld();
			this.hideBanner();
			this.state.running = true;
			this.state.lastTime = performance.now();
			this.updateHUD();
		},

		endGame: function (won) {
			var s = this.state;
			s.running = false;
			s.over = true;
			if (s.score > s.high) {
				s.high = s.score;
				this.saveHigh(s.high);
			}
			this.showBanner('over', won);
		},

		/* ------------------------------------------------------------- hero */
		updatePlayer: function (dt) {
			var p = this.player, s = this.state, k = this.keys;
			var left = !!(k.arrowleft || k.a), right = !!(k.arrowright || k.d);
			var up = !!(k.arrowup || k.w), down = !!(k.arrowdown || k.s);
			var dx = (right ? 1 : 0) - (left ? 1 : 0), dy = (down ? 1 : 0) - (up ? 1 : 0);
			var step = this.CFG.playerSpeed * s.scale * dt, len, nx, ny, r, j;

			p.moving = !!(dx || dy);
			nx = p.x;
			ny = p.y;
			if (p.moving) {
				len = Math.sqrt(dx * dx + dy * dy);
				p.dir = dy < 0 ? 'up' : dy > 0 ? 'down' : dx < 0 ? 'left' : 'right';
				nx = this.clamp(p.x + (dx / len) * step, 0, s.width - 32);
				ny = this.clamp(p.y + (dy / len) * step, s.groundY, s.height - 46);

				// Trees are solid: slide along them one axis at a time.
				r = this.playerLegRect(nx, p.y);
				for (j = 0; j < this.trees.length; j++) {
					if (this.overlap(r, this.treeRect(this.trees[j]))) { nx = p.x; break; }
				}
				r = this.playerLegRect(nx, ny);
				for (j = 0; j < this.trees.length; j++) {
					if (this.overlap(r, this.treeRect(this.trees[j]))) { ny = p.y; break; }
				}
			}
			p.x = nx;
			p.y = ny;
			this.place(p.el, p.x, p.y);

			var cls = 'character ' + (p.moving ? 'walk ' : 'stand ') + p.dir;
			if (p.fire > 0) cls += ' fire';
			if (p.hit > 0) cls += ' hit';
			this.setClass(p.el, cls);

			var op = (p.invuln > 0 && Math.floor(p.invuln / 120) % 2) ? '0.35' : '1';
			if (p.op !== op) { p.op = op; p.el.style.opacity = op; }
		},

		/* Y-sorting: hidden behind the canopy from above, in front below the root. */
		updateDepth: function () {
			var p = this.player, i, t, behind = false, z;
			for (i = 0; i < this.trees.length; i++) {
				t = this.trees[i];
				if (p.x + 32 > t.x && p.x < t.x + 48 && p.y + 23 < t.y + 36) {
					behind = true;
					break;
				}
			}
			z = behind ? '0' : '2';
			if (p.el._z !== z) { p.el._z = z; p.el.style.zIndex = z; }
		},

		shoot: function () {
			var s = this.state, p = this.player;
			if (!s.running || !p.alive || p.hit > 0 || s.shootTimer > 0) return;
			s.shootTimer = this.CFG.arrowCooldown;
			p.fire = this.CFG.fireAnim;
			this.setClass(p.el, 'character ' + (p.moving ? 'walk ' : 'stand ') + p.dir + ' fire');
			var a = {
				el: this.make('arrow up'),
				x: p.x + 16, y: p.y + 8, py: p.y + 8,
				vx: 0, vy: -this.CFG.arrowSpeed * s.scale,
				dead: false
			};
			this.place(a.el, a.x - 16, a.y - 5);
			this.arrows.push(a);
		},

		updateArrows: function (dt) {
			var i, a;
			for (i = this.arrows.length - 1; i >= 0; i--) {
				a = this.arrows[i];
				a.py = a.y;
				a.x += a.vx * dt;
				a.y += a.vy * dt;
				if (a.dead || a.y < -40 || a.y > this.state.height + 40 || a.x < -40 || a.x > this.state.width + 40) {
					a.el.remove();
					this.arrows.splice(i, 1);
					continue;
				}
				this.place(a.el, a.x - 16, a.y - 5);
			}
		},

		updateBombs: function (dt) {
			var i, b;
			for (i = this.bombs.length - 1; i >= 0; i--) {
				b = this.bombs[i];
				if (b.dead) {
					b.el.remove();
					this.bombs.splice(i, 1);
					continue;
				}
				b.vy += this.CFG.gravity * this.state.scale * dt;
				b.y += b.vy * dt;
				if (b.y >= b.targetY) {
					/* Surviving a ground blast earns less than shooting it down. */
					if (!this.explode(b.x, b.targetY, true)) this.state.score += 25;
					b.el.remove();
					this.bombs.splice(i, 1);
					continue;
				}
				this.place(b.el, b.x - 15.5, b.y - 5);
			}
		},

		/* Arrow hits are resolved in the sky, at the exact contact point. */
		destroyBomb: function (b) {
			if (b.dead) return;
			b.dead = true;
			b.el.remove();
			this.state.score += 100;
			var el = this.make('explosion');
			/* Original .explosion has margin-left:-64px, so left=x centres it. */
			this.place(el, b.x, b.y - 60);
			el.style.transform = 'scale(' + (0.55 * this.state.scale).toFixed(2) + ')';
			this.explosions.push({ el: el, t: 420 });
		},

		explode: function (x, y, onGround) {
			var el = this.make('explosion');
			var top = onGround ? y + 60 : y - 40;
			this.place(el, x, top);
			var k = this.state.scale;
			el.style.transform = 'scale(' + (0.65 * k).toFixed(2) + ')';
			this.explosions.push({ el: el, t: this.CFG.explosionMs });

			/* Tight damage radius, centred on the visible scaled burst. */
			var blast = { x: x - 45 * k, y: top - 8 * k, w: 90 * k, h: 90 * k }, i;
			var hitPlayer = this.player.alive && this.overlap(blast, this.playerRect());
			if (hitPlayer) this.damagePlayer();
			for (i = 0; i < this.hazards.length; i++) {
				if (!this.hazards[i].dying && this.overlap(blast, this.hazardRect(this.hazards[i]))) this.killHazard(this.hazards[i]);
			}
			return hitPlayer;
		},

		updateExplosions: function (ms) {
			var i;
			for (i = this.explosions.length - 1; i >= 0; i--) {
				this.explosions[i].t -= ms;
				if (this.explosions[i].t <= 0) {
					this.explosions[i].el.remove();
					this.explosions.splice(i, 1);
				}
			}
		},

		/* Death animation is reserved for the final life only. */
		damagePlayer: function () {
			var s = this.state, p = this.player;
			if (!p.alive || p.invuln > 0) return;
			s.lives--;
			if (s.lives <= 0) {
				p.alive = false;
				p.hit = 0;
				s.respawnTimer = this.CFG.deathPause;
				s.pendingOver = true;
				this.setClass(p.el, 'character stand dead');
				if (p.op !== '1') { p.op = '1'; p.el.style.opacity = '1'; }
			} else {
				p.hit = this.CFG.hitAnim;
				p.invuln = this.CFG.invulnerable;
				this.setClass(p.el, 'character stand ' + p.dir + ' hit');
			}
			this.updateHUD();
		},

		respawnPlayer: function () {
			var s = this.state, p = this.player;
			if (s.pendingOver) { this.endGame(false); return; }
			p.alive = true;
			p.invuln = this.CFG.invulnerable;
		},

		updateHUD: function () {
			var d = this.dom, s = this.state, i, op;
			var touchShow = s.running ? 'block' : 'none';
			if (d.touch && d.touch._show !== touchShow) {
				d.touch._show = touchShow;
				d.touch.style.display = touchShow;
			}
			s.zetHp = this.alien.alive ? this.alien.hp : 0;
			var scoreText = 'SCORE ' + s.score;
			if (s.lastScoreText !== scoreText) {
				s.lastScoreText = scoreText;
				d.score.textContent = scoreText;
			}
			if (s.lastTitle !== s.score) {
				s.lastTitle = s.score;
				document.title = 'Assignment 2 - Score ' + s.score;
			}
			if (s.lastLives !== s.lives) {
				s.lastLives = s.lives;
				for (i = 0; i < d.health.length; i++) {
					op = i < s.lives ? '1' : '0.25';
					if (d.health[i]._op !== op) { d.health[i]._op = op; d.health[i].style.opacity = op; }
				}
			}
		},

		/* -------------------------------------------------------- loop/core */
		update: function (dt, ms) {
			var s = this.state, p = this.player;

			s.shootTimer = Math.max(0, s.shootTimer - ms);
			if (p.fire > 0) p.fire -= ms;
			if (p.hit > 0) p.hit -= ms;
			if (p.invuln > 0) p.invuln -= ms;
			if (!p.alive && s.respawnTimer > 0) {
				s.respawnTimer -= ms;
				if (s.respawnTimer <= 0) this.respawnPlayer();
			}

			if (p.alive) this.updatePlayer(dt);
			this.updateDepth();
			this.updateAlien(dt, ms);
			this.updateArrows(dt);
			// Resolve arrow hits before bombs reach the ground.
			this.checkCollisions();
			this.updateBombs(dt);
			this.updateExplosions(ms);
			this.updateHazards(dt, ms);
			this.updateSpawns(ms);
			this.updateHUD();
		},

		loop: function (now) {
			var s = this.state;
			var ms = Math.min(Math.max(now - s.lastTime, 0), 50);
			s.lastTime = now;
			if (s.running) this.update(ms / 1000, ms);
			window.requestAnimationFrame(function (t) { Game.loop(t); });
		}
	};

	document.addEventListener('DOMContentLoaded', function () { Game.init(); });
}());
