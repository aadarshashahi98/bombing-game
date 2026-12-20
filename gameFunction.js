/*
 * gameFunction.js - Zet Bomber game rules (pure JavaScript)
 * Extends window.Game created by game.js. No extra CSS and no extra HTML.
 *
 * Only ONE playable character exists: the player. The obstacles are plain
 * bushes (the original .enemy.appear / .enemy.hide sprites) that pop up at
 * random positions; they are not characters and they never shoot arrows.
 * All arrows belong to the player and fly upward to destroy falling bombs.
 */
(function () {
	'use strict';

	var Game = window.Game;
	if (!Game) return;

	/* --------------------------------------------------------------- Zet */
	Game.updateAlien = function (dt, ms) {
		var a = this.alien, s = this.state;

		if (!a.alive) {
			if (a.respawn > 0) {
				a.respawn -= ms;
				if (a.respawn <= 0) this.respawnAlien();
			}
			return;
		}

		// ZET movement: left to right, right to left, with a zig-zag bob.
		a.x += a.dir * (this.CFG.alienSpeed + 18 * (s.wave - 1)) * s.scale * dt;
		if (a.x <= 0) { a.x = 0; a.dir = 1; }
		if (a.x >= s.width - 86) { a.x = s.width - 86; a.dir = -1; }
		a.bob += dt * 2.6;
		a.y = Math.round(s.height * 0.15 + Math.sin(a.bob) * 12);
		this.place(a.el, a.x, a.y);

		if (a.flash > 0) {
			a.flash -= ms;
			if (a.flash <= 0) a.el.style.filter = '';
		}

		// Bombing animation: randomized position, speed and timing.
		s.bombTimer -= ms;
		if (s.bombTimer <= 0) {
			this.dropBomb();
			s.bombTimer = this.CFG.bombInterval * this.rand(0.7, 1.3) / (1 + 0.18 * (s.wave - 1));
		}
	};

	Game.dropBomb = function () {
		var a = this.alien, s = this.state;
		// Random release point near Zet; after release the bomb is affected by
		// gravity only - it falls straight down with no horizontal movement.
		var x = this.clamp(a.x + 43 + this.rand(-35, 35), 16, s.width - 16);
		var depth = Math.min(50 * s.scale, Math.max(0, s.height - s.groundY - 24));
		var b = {
			el: this.make('bomb'),
			x: x,
			y: a.y + 90 * s.scale,
			vy: (this.rand(this.CFG.bombSpeedMin, this.CFG.bombSpeedMax) + s.wave * 8) * s.scale,
			targetY: s.groundY + this.rand(0, depth),
			dead: false
		};
		this.place(b.el, b.x - 15.5, b.y - 5);
		this.bombs.push(b);
	};

	Game.respawnAlien = function () {
		var a = this.alien, s = this.state;
		a.alive = true;
		a.hp = this.CFG.alienHp + s.wave;
		a.x = Math.round(s.width / 2 - 43);
		a.y = Math.round(s.height * 0.15);
		a.dir = Math.random() < 0.5 ? -1 : 1;
		this.setClass(a.el, 'alien');
		a.el.style.filter = '';
		this.place(a.el, a.x, a.y);
		s.bombTimer = this.CFG.bombInterval * this.rand(0.8, 1.2) / (1 + 0.18 * (s.wave - 1));
	};

	/* ------------------------------------------------ solid tree obstacles */
	Game.spawnTrees = function () {
		var s = this.state, i, j, x, y, ok, tries, el, t;
		var count = 3, margin = 50, safeX = s.width / 2 - 16, safeY = this.player.y;
		var minY = s.groundY + 12, maxY = Math.max(minY, s.height - 60);
		for (i = 0; i < count; i++) {
			for (tries = 0; tries < 60; tries++) {
				x = Math.round(this.rand(margin, Math.max(margin + 1, s.width - margin - 48)));
				y = Math.round(this.rand(minY, maxY));
				// Keep clear of the player's start and of other trees in both axes.
				ok = !(Math.abs(x - safeX) < 90 && Math.abs(y - safeY) < 70);
				for (j = 0; j < this.trees.length && ok; j++) {
					if (Math.abs(x - this.trees[j].x) < 90 && Math.abs(y - this.trees[j].y) < 55) ok = false;
				}
				if (ok) break;
			}
			el = this.make('tree');
			el.style.width = '48px';
			el.style.height = '60px';
			el.style.backgroundImage = 'url(images/tree.png)';
			el.style.backgroundSize = 'contain';
			el.style.backgroundRepeat = 'no-repeat';
			el.style.zIndex = '1';
			t = {
				el: el, x: x, y: y,
				depth: maxY > minY ? (y - minY) / (maxY - minY) : 0
			};
			this.place(el, t.x, t.y);
			this.trees.push(t);
		}
	};

	/* --------------------------------------------- random bush obstacles */
	Game.updateSpawns = function (ms) {
		var s = this.state;
		s.hazardTimer -= ms;
		if (s.hazardTimer <= 0) {
			this.spawnHazard();
			s.hazardTimer = this.CFG.hazardInterval * this.rand(0.7, 1.3) / (1 + 0.15 * (s.wave - 1));
		}
	};

	Game.spawnHazard = function () {
		var s = this.state;
		var el = this.make('enemy appear');
		var h = {
			el: el,
			x: this.rand(20, Math.max(21, s.width - 32)),
			y: s.groundY + 26,
			mode: 'appear',
			t: 3200,
			dying: false
		};
		this.place(el, h.x, h.y);
		this.hazards.push(h);
	};

	Game.updateHazards = function (dt, ms) {
		var i, h;
		for (i = this.hazards.length - 1; i >= 0; i--) {
			h = this.hazards[i];
			h.t -= ms;
			if (h.t <= 0) {
				if (h.mode === 'appear') {
					h.mode = h.dying ? 'dead' : 'hide';
					h.t = h.dying ? 2000 : 1200;
				} else {
					h.el.remove();
					this.hazards.splice(i, 1);
					continue;
				}
			}
			this.setClass(h.el, 'enemy ' + h.mode);
		}
	};

	Game.killHazard = function (h) {
		h.dying = true;
		if (h.mode === 'appear') h.t = 1;
		else { h.mode = 'dead'; h.t = 2000; this.setClass(h.el, 'enemy dead'); }
		this.state.score += 50;
	};

	/* --------------------------------------------------------- collisions */
	Game.checkCollisions = function () {
		var i, j, a, b, h, ar, pr = this.playerRect();

		// Every arrow in the game is a player arrow travelling upward.
		for (i = this.arrows.length - 1; i >= 0; i--) {
			a = this.arrows[i];
			if (a.dead) continue;
			ar = this.arrowRect(a);

			// Destroy the bomb before it touches the ground.
			for (j = this.bombs.length - 1; j >= 0; j--) {
				b = this.bombs[j];
				if (!b.dead && this.overlap(ar, this.bombRect(b))) {
					this.destroyBomb(b);
					a.dead = true;
					break;
				}
			}
			if (a.dead) continue;

			if (this.alien.alive && this.overlap(ar, this.alienRect())) {
				a.dead = true;
				this.alien.hp--;
				this.state.score += 100;
				this.alien.flash = 150;
				this.alien.el.style.filter = 'brightness(2.4)';
				if (this.alien.hp <= 0) this.killAlien();
				continue;
			}

			for (j = this.hazards.length - 1; j >= 0; j--) {
				h = this.hazards[j];
				if (!h.dying && this.overlap(ar, this.hazardRect(h))) {
					this.killHazard(h);
					a.dead = true;
					break;
				}
			}
		}

		// A bomb that lands on the hero detonates immediately.
		for (j = this.bombs.length - 1; j >= 0; j--) {
			b = this.bombs[j];
			if (!b.dead && this.player.alive && this.overlap(this.bombRect(b), pr)) {
				b.dead = true;
				this.explode(b.x, b.y, false);
				b.el.remove();
				this.bombs.splice(j, 1);
			}
		}
	};

	Game.killAlien = function () {
		var s = this.state, a = this.alien;
		a.alive = false;
		s.score += 500;
		this.explode(a.x + 43, a.y + 47, false);
		if (s.wave >= this.CFG.maxWave) {
			this.endGame(true);
			return;
		}
		s.wave++;
		a.respawn = 1600;
	};
}());
