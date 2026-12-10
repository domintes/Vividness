// ==UserScript==
// @name Vividness (Testo 1.4.1)
// @author Domintes
// @namespace https://github.com/Domintes
// @icon https://i.ibb.co/0yMPW52Q/icon-64.png
// @version 1.4.1
// @license MIT
// @match *://*/*
// @grant none
// @description Adjust media brightness, contrast, saturation, temperature, gamma and sharpness with optional quality preservation.
// @run-at document-idle
// ==/UserScript==
(function () {
	"use strict";
	const STORAGE_KEY = "vividness-settings-v1";
	const SETTINGS_VERSION = 3;
	const NS = "http://www.w3.org/2000/svg";
	const FILTER_ID = "vividness-filter";
	const DEFAULT_SETTINGS = Object.freeze({
		brightness: 0,
		contrast: 0,
		saturate: 0,
		temperature: 0,
		sharpness: 0,
		gamma: 1
	});
	const QUALITY_CONFIG = Object.freeze({
		smoothingRadius: 0.65,
		smoothingStrength: 0.15
	});
	const CONTROL_CONFIG = [
		{
			key: "brightness",
			symbol: "☀",
			label: "Brightness",
			step: 1,
			min: -100,
			max: 100,
			extendedMin: -100,
			extendedMax: 500
		},
		{
			key: "contrast",
			symbol: "◑",
			label: "Contrast",
			step: 1,
			min: -100,
			max: 100,
			extendedMin: -100,
			extendedMax: 500
		},
		{
			key: "saturate",
			symbol: "🎨︎",
			label: "Saturation",
			step: 1,
			min: -100,
			max: 100,
			extendedMin: -100,
			extendedMax: 500
		},
		{
			key: "temperature",
			symbol: "🌡︎",
			label: "Temperature",
			step: 1,
			min: -100,
			max: 100,
			extendedMin: -500,
			extendedMax: 500
		},
		{
			key: "gamma",
			symbol: "☣︎",
			label: "Gamma",
			step: 0.01,
			min: 0.01,
			max: 3,
			extendedMin: 0.01,
			extendedMax: 10
		},
		{
			key: "sharpness",
			symbol: "⛆",
			label: "Sharpness",
			step: 1,
			min: -100,
			max: 100,
			extendedMin: -500,
			extendedMax: 500
		}
    ];
	const preset = overrides => Object.freeze({
		...DEFAULT_SETTINGS,
		...overrides
	});
	const BUILT_IN_PROFILES = Object.freeze({
		Default: preset({}),
		"Shadow Recovery": preset({
			gamma: 0.80
		}),
		"Highlight Softening": preset({
			brightness: -5,
			contrast: -8
		}),
		"Flat Image Correction": preset({
			contrast: 8
		}),
		"Soft Contrast": preset({
			contrast: -12
		}),
		"Midtone Darkening": preset({
			gamma: 1.20
		}),
		"Dim Viewing": preset({
			brightness: -15,
			contrast: -5,
			gamma: 0.95,
			saturate: -5
		}),
		"Night Viewing": preset({
			brightness: -25,
			contrast: -5,
			gamma: 0.95,
			saturate: -15,
			temperature: 20
		}),
		"Low Distraction": preset({
			brightness: -8,
			contrast: -10,
			saturate: -40,
			temperature: 8
		}),
		"Minimal Distraction": preset({
			brightness: -15,
			contrast: -15,
			saturate: -75,
			sharpness: -10
		}),
		"Natural Soft": preset({
			contrast: -3,
			saturate: -10
		}),
		"Vivid Mild": preset({
			contrast: 3,
			saturate: 12
		}),
		"Vivid Strong": preset({
			contrast: 5,
			saturate: 25
		}),
		"Warm Media": preset({
			saturate: -5,
			temperature: 20
		}),
		"Cool Media": preset({
			temperature: -15
		}),
		Anime: preset({
			contrast: 3,
			saturate: 10,
			sharpness: 2
		}),
		"Compressed Video": preset({
			contrast: -3,
			saturate: -5,
			sharpness: -15
		}),
		"Detail Enhancement": preset({
			sharpness: 4
		}),
		"Dark Gameplay": preset({
			contrast: -5,
			gamma: 0.75
		}),
		Grayscale: preset({
			saturate: -100
		}),
		"Soft Grayscale": preset({
			contrast: -10,
			saturate: -100,
			sharpness: -10
		}),
		"High Contrast": preset({
			contrast: 15
		}),
		"Low-Light Compression": preset({
			gamma: 0.90,
			contrast: -8,
			saturate: -8,
			sharpness: -10
		}),
		"Natural Detail": preset({
			contrast: 2,
			saturate: 4,
			sharpness: 2
		})
	});
	let settings = {
		...DEFAULT_SETTINGS
	};
	let compatibilityMode = false;
	let workOnImages = true;
	let extendedLimits = false;
	let keepQuality = true;
	let customProfiles = Object.create(null);
	let currentProfile = "Default";
	let panel, panelContent, observer;
	let panelOpen = false,
		panelModal = false;
	let renderFrame = 0,
		saveTimer = 0;
	let activeFilter = "";
	const media = new Set();
	const roots = new Map();
	const originalFilters = new WeakMap();

	function getControlLimits(key, extended = extendedLimits) {
		const control = CONTROL_CONFIG.find(item => item.key === key);
		return extended ? {
			min: control.extendedMin,
			max: control.extendedMax
		} : {
			min: control.min,
			max: control.max
		};
	}

	function clampSettings(values, extended = extendedLimits) {
		const result = {};
		for (const {
				key
			}
			of CONTROL_CONFIG) {
			const {
				min,
				max
			} = getControlLimits(key, extended);
			const value = Number(values?.[key] ?? DEFAULT_SETTINGS[key]);
			result[key] = Number.isFinite(value) ? Math.min(max, Math.max(
				min, value)) : DEFAULT_SETTINGS[key];
		}
		return result;
	}

	function allProfiles() {
		return {
			...BUILT_IN_PROFILES,
			...customProfiles
		};
	}

	function migrateLegacyProfile(profile) {
		return {
			...profile,
			brightness: (Number(profile.brightness ?? 1) - 1) * 100,
			contrast: (Number(profile.contrast ?? 1) - 1) * 100,
			saturate: (Number(profile.saturate ?? 1) - 1) * 100,
			sharpness: Number(profile.sharpness ?? 0) * 20
		};
	}

	function loadSavedState() {
		try {
			const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
			if (!saved || typeof saved !== "object") return;
			extendedLimits = saved.extendedLimits === true;
			compatibilityMode = saved.compatibilityMode === true;
			workOnImages = saved.workOnImages !== false;
			keepQuality = saved.keepQuality !== false;
			const source = saved.customProfiles ?? saved.profiles ?? {};
			for (const [name, profile] of Object.entries(source)) {
				if (!name || name === "Default" || !profile ||
					typeof profile !== "object") continue;
				const migrated = clampSettings(saved.settingsVersion >= 2 ?
					profile : migrateLegacyProfile(profile), true);
				if (Object.hasOwn(BUILT_IN_PROFILES, name)) {
					// Preserve old modified presets under a separate name.
					if (saved.settingsVersion < 3 && CONTROL_CONFIG.some(({
							key
						}) => migrated[key] !== BUILT_IN_PROFILES[name][
							key])) {
						let legacyName = `${name} (Legacy)`;
						let index = 2;
						while (Object.hasOwn(customProfiles, legacyName) ||
							Object.hasOwn(source, legacyName)) legacyName =
							`${name} (Legacy ${index++})`;
						customProfiles[legacyName] = migrated;
					}
					continue;
				}
				customProfiles[name] = migrated;
			}
			const profiles = allProfiles();
			currentProfile = Object.hasOwn(profiles, saved.currentProfile) ?
				saved.currentProfile : "Default";
			settings = clampSettings(saved.settings ?? profiles[
				currentProfile]);
		} catch (error) {
			console.warn("[Vividness] Unable to load settings:", error);
		}
	}

	function saveState() {
		clearTimeout(saveTimer);
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify({
				settingsVersion: SETTINGS_VERSION,
				customProfiles,
				currentProfile,
				settings,
				compatibilityMode,
				workOnImages,
				extendedLimits,
				keepQuality
			}));
		} catch (error) {
			/* Storage may be unavailable. */ }
	}

	function scheduleSave() {
		clearTimeout(saveTimer);
		saveTimer = setTimeout(saveState, 200);
	}

	function svgNode(type, attributes = {}) {
		const node = document.createElementNS(NS, type);
		for (const [key, value] of Object.entries(attributes)) node
			.setAttribute(key, String(value));
		return node;
	}

	function createSvgFilter(root) {
		const svg = svgNode("svg", {
			"aria-hidden": "true",
			width: 0,
			height: 0
		});
		svg.style.cssText =
			"position:absolute;width:0;height:0;overflow:hidden;pointer-events:none";
		const defs = svgNode("defs");
		const filter = svgNode("filter", {
			id: FILTER_ID,
			x: "-10%",
			y: "-10%",
			width: "120%",
			height: "120%",
			"color-interpolation-filters": "sRGB"
		});
		defs.append(filter);
		svg.append(defs);
		(root === document ? document.body : root)
		.append(svg);
		return {
			svg,
			filter
		};
	}

	function appendQualityStage(filter, input) {
		filter.append(svgNode("feGaussianBlur", {
			in: input,
			stdDeviation: QUALITY_CONFIG.smoothingRadius,
			edgeMode: "duplicate",
			result: "quality-smoothed"
		}));
		filter.append(svgNode("feComposite", {
			in: input,
			in2: "quality-smoothed",
			operator: "arithmetic",
			k1: 0,
			k2: 1 - QUALITY_CONFIG.smoothingStrength,
			k3: QUALITY_CONFIG.smoothingStrength,
			k4: 0,
			result: "quality-output"
		}));
		return "quality-output";
	}

	function updateSvgFilter(filter) {
		const stages = document.createDocumentFragment();
		let input = "SourceGraphic";
		const append = (type, attributes) => {
			const node = svgNode(type, attributes);
			stages.append(node);
			return node;
		};
		// Use the same color space in both modes to avoid changing preset behavior.
		if (settings.temperature !== 0) {
			const warmth = settings.temperature / 500;
			append("feColorMatrix", {
				in: input,
				type: "matrix",
				values: `${1 + warmth} 0 0 0 0  0 1 0 0 0  0 0 ${1 - warmth} 0 0  0 0 0 1 0`,
				result: "temperature-output"
			});
			input = "temperature-output";
		}
		if (settings.gamma !== 1) {
			const gamma = append("feComponentTransfer", {
				in: input,
				result: "gamma-output"
			});
			for (const channel of ["R", "G", "B"]) gamma.append(svgNode(
				`feFunc${channel}`, {
					type: "gamma",
					amplitude: 1,
					offset: 0,
					exponent: settings.gamma
				}));
			input = "gamma-output";
		}
		if (keepQuality) input = appendQualityStage(stages, input);
		if (settings.sharpness < 0) {
			append("feGaussianBlur", {
				in: input,
				stdDeviation: -settings.sharpness / 50,
				edgeMode: "duplicate",
				result: "sharpness-output"
			});
		} else if (settings.sharpness > 0) {
			const amount = settings.sharpness / 100;
			append("feConvolveMatrix", {
				in: input,
				order: 3,
				divisor: 1,
				preserveAlpha: "true",
				edgeMode: "duplicate",
				kernelMatrix: `${-amount} ${-amount} ${-amount} ${-amount} ${1 + amount * 8} ${-amount} ${-amount} ${-amount} ${-amount}`,
				result: "sharpness-output"
			});
		}
		filter.replaceChildren(stages);
	}

	function buildFilterString() {
		const filters = [];
		for (const key of ["brightness", "contrast", "saturate"]) {
			if (settings[key] !== 0) filters.push(
				`${key}(${Math.max(0, 1 + settings[key] / 100)})`);
		}
		if (keepQuality || settings.temperature !== 0 || settings.gamma !==
			1 || settings.sharpness !== 0) filters.push(
			`url(#${FILTER_ID})`);
		return filters.join(" ");
	}

	function restoreElementFilter(element) {
		const original = originalFilters.get(element);
		if (!original) return;
		if (element.style.getPropertyValue("filter") === original.applied &&
			element.style.getPropertyPriority("filter") === original
			.appliedPriority) {
			if (original.value) element.style.setProperty("filter", original
				.value, original.priority);
			else element.style.removeProperty("filter");
		}
		originalFilters.delete(element);
	}

	function setElementFilter(element) {
		if (!activeFilter || (!workOnImages && element.matches("img"))) {
			restoreElementFilter(element);
			return;
		}
		const value = element.style.getPropertyValue("filter");
		const priority = element.style.getPropertyPriority("filter");
		let original = originalFilters.get(element);
		if (!original || value !== original.applied || priority !== original
			.appliedPriority) {
			original = {
				value,
				priority
			};
			originalFilters.set(element, original);
		}
		const nextPriority = compatibilityMode ? "important" : "";
		if (value !== original.applied || priority !== nextPriority ||
			original.requested !== activeFilter) {
			element.style.setProperty("filter", activeFilter, nextPriority);
			original.applied = element.style.getPropertyValue("filter");
			original.appliedPriority = element.style.getPropertyPriority(
				"filter");
			original.requested = activeFilter;
		}
	}

	function observeRoot(root) {
		if (roots.has(root)) return;
		const entry = createSvgFilter(root);
		roots.set(root, entry);
		updateSvgFilter(entry.filter);
		observer.observe(root, {
			childList: true,
			subtree: true,
			attributes: true,
			attributeFilter: ["style"]
		});
	}

	function scanMedia(root) {
		if (root === panel || panel?.contains(root)) return;
		if (root.matches?.("video, img")) {
			media.add(root);
			setElementFilter(root);
		}
		for (const element of root.querySelectorAll?.("video, img") ?? []) {
			media.add(element);
			setElementFilter(element);
		}
		if (!compatibilityMode) return;
		const discover = element => {
			if (element === panel || panel?.contains(element) || !
				element.shadowRoot || roots.has(element.shadowRoot))
				return;
			observeRoot(element.shadowRoot);
			scanMedia(element.shadowRoot);
		};
		discover(root);
		for (const element of root.querySelectorAll?.("*") ?? []) discover(
			element);
	}

	function pruneMedia() {
		for (const element of media) {
			if (!element.isConnected || (!compatibilityMode && element
					.getRootNode() !== document)) {
				restoreElementFilter(element);
				media.delete(element);
			}
		}
		let changed = false;
		for (const [root, entry] of roots) {
			if (root !== document && (!compatibilityMode || !root.host
					.isConnected)) {
				entry.svg.remove();
				roots.delete(root);
				changed = true;
			}
		}
		if (changed) {
			observer.disconnect();
			for (const root of roots.keys()) observer.observe(root, {
				childList: true,
				subtree: true,
				attributes: true,
				attributeFilter: ["style"]
			});
		}
	}

	function applyFilters() {
		activeFilter = buildFilterString();
		pruneMedia();
		for (const {
				filter
			}
			of roots.values()) updateSvgFilter(filter);
		for (const element of media) setElementFilter(element);
	}

	function scheduleRender() {
		if (renderFrame) return;
		renderFrame = requestAnimationFrame(() => {
			renderFrame = 0;
			applyFilters();
		});
	}

	function formatSettingValue(key, value) {
		return key === "gamma" ? Number(value)
			.toFixed(2) : String(value);
	}
	const find = id => panelContent.getElementById(id);

	function updateControlValues() {
		for (const {
				key
			}
			of CONTROL_CONFIG) {
			const {
				min,
				max
			} = getControlLimits(key);
			for (const suffix of ["range", "number"]) {
				const input = find(`${key}-${suffix}`);
				input.min = min;
				input.max = max;
				input.value = formatSettingValue(key, settings[key]);
			}
		}
	}

	function updateProfileOptions() {
		const select = find("vividness-profile");
		select.replaceChildren();
		for (const [name, profile] of Object.entries(allProfiles())) {
			const option = document.createElement("option");
			option.value = name;
			option.textContent =
				`${name} ┃ ${CONTROL_CONFIG.map(({ key, symbol }) => `
			$ {
				symbol
			}∶
			$ {
				formatSettingValue(key, profile[key])
			}
			`).join(" │")}`;
			select.append(option);
		}
		select.value = currentProfile;
		find("vividness-delete-profile")
			.disabled = !Object.hasOwn(customProfiles, currentProfile);
	}

	function loadProfile(name) {
		const profiles = allProfiles();
		if (!Object.hasOwn(profiles, name)) return;
		currentProfile = name;
		settings = clampSettings(profiles[name]);
		updateControlValues();
		updateProfileOptions();
		scheduleRender();
		saveState();
	}

	function saveProfile() {
		const input = find("vividness-profile-name");
		const name = input.value.trim() || currentProfile;
		if (Object.hasOwn(BUILT_IN_PROFILES, name)) {
			input.setCustomValidity(
				"Choose a name other than a built-in profile.");
			input.reportValidity();
			return;
		}
		customProfiles[name] = {
			...settings
		};
		currentProfile = name;
		input.value = "";
		updateProfileOptions();
		saveState();
	}

	function deleteProfile() {
		if (!Object.hasOwn(customProfiles, currentProfile)) return;
		delete customProfiles[currentProfile];
		loadProfile("Default");
	}

	function buildPanel() {
		panel = document.createElement("dialog");
		panel.id = "vividness-dialog";
		panel.style.cssText =
			"position:fixed;inset:auto;margin:0;top:20px;right:20px;z-index:2147483647;padding:0;border:0;background:transparent;color:inherit;max-width:none;max-height:none;overflow:visible";
		panel.style.setProperty("pointer-events", "auto", "important");
		panel.style.setProperty("user-select", "auto", "important");
		panel.tabIndex = -1;
		const host = document.createElement("div");
		panelContent = host.attachShadow({
			mode: "open"
		});
		// Construct the interface without innerHTML or a Trusted Types policy.
		const create = (tag, attrs = {}, text = "") => {
			const element = document.createElement(tag);
			for (const [key, value] of Object.entries(attrs)) element
				.setAttribute(key, value);
			if (text) element.textContent = text;
			return element;
		};
		const style = create("style", {}, `
			: host  {
				color - scheme: dark;
				font: 13 px / 1.35 system - ui, sans - serif;
				pointer - events: auto!important;
			}

			* {
				box - sizing: border - box;
			}

			.panel  {
				width: 408 px;
				max - width: calc(100 vw - 32 px);
				padding: 14 px;
				color: #f4f4f2;
				background: #202523;
				border:1px solid # 59615 c;
				border - radius: 8 px;
				box - shadow: 0 8 px 28 px #0008;
				}

				header,.vividness-profiles-select-section,.profile-actions  {
				display:flex;
				align-items:center;
				gap:8px;
				}

			header {
				justify-content:space-between;
				margin-bottom:12px;
				font-size:15px;
				font-weight:650;
				}

				button,select,input[type= number], input[type = text]  {
				min - height: 28 px;
				color: inherit;
				background: #303733;
				border:1px solid # 606963;
				border - radius: 4 px;
				font: inherit;
			}

			button  {
			padding: 4 px 8 px;
			cursor: pointer;
			}

			button: disabled  {
			opacity: .45;
			cursor: default;
			}

			.vividness - close - button  {
				font - size: 18 px;
				color: #ff5353b7;
				background: #ff53531a;
				border: 1 px solid #ff535338;
				transition: all .3 s;
				}

			.vividness - close - button: hover  {
				color: #ff5353e7;
				background: #ff535348;
				border - color: #ff53539c;
				}

			.control  {
				display: grid;
				grid - template - columns: 118 px minmax(50 px, 1 fr) 54 px 28 px;
				align - items: center;
				gap: 8 px;
				min - height: 32 px;
				}

				input[type = range]  {
				width: 100 % ;
				height: 18 px;
				appearance: none;
				background: transparent;
				margin: 0;
			}

			input[type = range]::-webkit - slider - runnable - track  {
				height: 6 px;
				background: var (--range - track);
				border - radius: 999 px;
				}

			input[type = range]::-moz - range - track  {
				height: 6 px;
				background: var (--range - track);
				border - radius: 999 px;
				}

			input[type = range]::-webkit - slider - thumb  {
				width: 14 px;
				height: 14 px;
				margin - top: -4 px;
				appearance: none;
				background: #b6d47c;
				border: 2 px solid #202523;
				border-radius:50%;
				}

			input[type= range]::-moz - range - thumb  {
				width: 14 px;
				height: 14 px;
				background: #b6d47c;
				border: 2 px solid #202523;
				border-radius:50%;
				}

				input[type= number]  {
					width: 54 px;
					padding: 3 px 5 px;
					}

				.reset  {
					width: 28 px;
					padding: 3 px 0;
					}

				.vividness - checkbox - item  {
						display: flex;
						align - items: center;
						gap: 8 px;
						padding: 4 px 0;
						margin: 0;
						}

				.vividness - checkbox - item input  {
					accent - color: #b6d47c;
					}

				.vividness - extended - limits - input  {
					border - top: 1 px solid #4a524d;
					border-bottom:1px solid # 4 a524d;
					padding: 12 px 0;
					margin: 12 px 0;
					}

				.vividness - profiles - select - section  {
					padding - top: 4 px;
					}

				select  {
				min - width: 0;
				flex: 1;
				padding: 3 px 6 px;
				}

			.profile - actions  {
				margin - top: 8 px;
			}

				input[type = text]  {
				min - width: 0;
				flex: 1;
				padding: 4 px 7 px;
				}

				.vividness - checkbox - items - section  {
					margin: 12 px 0;
					border - top: 1 px solid #4a524d;
				}

				@media(max-width:420px)  {
				.panel  {
					width:calc(100vw - 24px);
				}

				.control  {
					grid-template-columns:102px minmax(40px,1fr) 54px 28px;
					gap:6px;
				}

				input[type= number]::-webkit - inner - spin - button, input[type = number]::-webkit - outer - spin - button  {
					appearance: none;
					margin: 0;
				}

			}
		`);
		const section = create("section", {
			class: "panel",
			"aria-label": "Vividness controls"
		});
		const header = create("header");
		const close = create("button", {
			class: "vividness-close-button",
			id: "vividness-close",
			type: "button",
			"aria-label": "Close",
			title: "Close"
		}, "✗");
		header.append(create("span", {}, "Vividness"), close);
		section.append(header);
		const checkbox = (id, label, checked, change, extraClass = "",
			title = "") => {
			const wrapper = create("label", {
				class: `vividness-checkbox-item ${extraClass}`,
				title
			});
			const input = create("input", {
				id,
				type: "checkbox"
			});
			input.checked = checked;
			input.addEventListener("change", () => change(input
				.checked));
			wrapper.append(input, create("span", {}, label));
			return wrapper;
		};
		section.append(checkbox("vividness-extended-limits",
			"Extended Limits", extendedLimits, value => {
				extendedLimits = value;
				settings = clampSettings(settings);
				updateControlValues();
				scheduleRender();
				saveState();
			}, "vividness-extended-limits-input"));
		const rows = create("div", {
			class: "vividness-parameters-range-section"
		});
		for (const {
				key,
				symbol,
				label,
				step
			}
			of CONTROL_CONFIG) {
			const row = create("div", {
				class: "control"
			});
			const range = create("input", {
				id: `${key}-range`,
				type: "range",
				step
			});
			const number = create("input", {
				id: `${key}-number`,
				type: "number",
				step,
				"aria-label": `${label} value`
			});
			const reset = create("button", {
				class: "reset",
				id: `${key}-reset`,
				type: "button",
				title: `Reset ${label} to default`,
				"aria-label": `Reset ${label} to default`
			}, "⭯");
			range.style.setProperty("--range-track",
				"linear-gradient(to right,rgba(56,189,248,.15),rgba(129,140,248,.65) 22%,rgba(182,212,124,.85) 50%,rgba(250,204,21,.85) 70%,rgba(249,115,22,.65) 85%,rgba(239,68,68,.15))"
				);
			const update = (value, normalize = false) => {
				if (value === "" || !Number.isFinite(Number(value)))
					return;
				const {
					min,
					max
				} = getControlLimits(key);
				settings[key] = Math.min(max, Math.max(min, Number(
					value)));
				range.value = settings[key];
				if (normalize) number.value = formatSettingValue(key,
					settings[key]);
				scheduleRender();
				scheduleSave();
			};
			range.addEventListener("input", () => update(range.value,
			true));
			number.addEventListener("input", () => update(number.value));
			number.addEventListener("change", () => {
				update(number.value, true);
				number.value = formatSettingValue(key, settings[
					key]);
			});
			reset.addEventListener("click", () => {
				settings[key] = DEFAULT_SETTINGS[key];
				updateControlValues();
				scheduleRender();
				saveState();
			});
			row.append(create("label", {
				for: `${key}-range`,
				class: "label"
			}, `${symbol} ${label}`), range, number, reset);
			rows.append(row);
		}
		section.append(rows);
		const checks = create("div", {
			class: "vividness-checkbox-items-section"
		});
		checks.append(checkbox("vividness-compatibility",
			"Compatibility Mode", compatibilityMode, value => {
				compatibilityMode = value;
				pruneMedia();
				if (value) scanMedia(document);
				scheduleRender();
				saveState();
			}, "vividness-compatibility-mode-input"), checkbox(
			"vividness-images", "Work on Images", workOnImages,
			value => {
				workOnImages = value;
				scheduleRender();
				saveState();
			}, "vividness-work-on-images-input"), checkbox(
			"vividness-keep-quality", "Keep Quality", keepQuality,
			value => {
				keepQuality = value;
				scheduleRender();
				saveState();
			}, "vividness-keep-quality-input",
			"Experimental mild spatial smoothing to reduce visible artifacts; may soften detail."
			));
		section.append(checks);
		const profileRow = create("div", {
			class: "vividness-profiles-select-section"
		});
		const select = create("select", {
			id: "vividness-profile",
			"aria-label": "Profile"
		});
		const remove = create("button", {
			id: "vividness-delete-profile",
			type: "button",
			title: "Delete profile"
		}, "Delete");
		select.addEventListener("change", () => loadProfile(select.value));
		remove.addEventListener("click", deleteProfile);
		profileRow.append(select, remove);
		const actions = create("div", {
			class: "profile-actions"
		});
		const name = create("input", {
			id: "vividness-profile-name",
			type: "text",
			maxlength: 40,
			placeholder: "Profile name",
			"aria-label": "Profile name"
		});
		const save = create("button", {
			id: "vividness-save-profile",
			type: "button"
		}, "Save");
		name.addEventListener("input", () => name.setCustomValidity(""));
		save.addEventListener("click", saveProfile);
		actions.append(name, save);
		section.append(profileRow, actions);
		panelContent.append(style, section);
		panel.append(host);
		document.head.append(create("style", {},
			"#vividness-dialog::backdrop { background:transparent; }"
			));
		document.body.append(panel);
		close.addEventListener("click", togglePanel);
		panel.addEventListener("cancel", event => {
			event.preventDefault();
			panelOpen = false;
			updatePanelVisibility();
		});
		updateControlValues();
		updateProfileOptions();
	}

	function isFullscreen() {
		return Boolean(document.fullscreenElement || document
			.webkitFullscreenElement);
	}

	function updatePanelVisibility() {
		const modal = panelOpen && isFullscreen();
		if (panel.open && panelModal !== modal) {
			panel.close();
			panelModal = false;
		}
		if (panelOpen && !panel.open) {
			if (modal) panel.showModal();
			else panel.show();
			panelModal = modal;
		} else if (!panelOpen && panel.open) {
			panel.close();
			panelModal = false;
		}
		if (modal && !panelContent.activeElement) find("brightness-range")
			.focus({
				preventScroll: true
			});
	}

	function togglePanel() {
		panelOpen = !panelOpen;
		updatePanelVisibility();
	}

	function cycleProfile(direction) {
		const names = Object.keys(allProfiles());
		loadProfile(names[(names.indexOf(currentProfile) + direction + names
			.length) % names.length]);
	}

	function initialize() {
		loadSavedState();
		buildPanel();
		activeFilter = buildFilterString();
		observer = new MutationObserver(records => {
			let removed = false;
			for (const record of records) {
				if (record.type === "attributes" && media.has(record
						.target)) setElementFilter(record.target);
				for (const node of record.addedNodes)
					if (node.nodeType === Node.ELEMENT_NODE)
						scanMedia(node);
				if (record.removedNodes.length) removed = true;
			}
			if (removed) pruneMedia();
		});
		observeRoot(document);
		scanMedia(document);
		document.addEventListener("fullscreenchange",
		updatePanelVisibility);
		document.addEventListener("webkitfullscreenchange",
			updatePanelVisibility);
		window.addEventListener("pagehide", saveState);
		window.addEventListener("keydown", event => {
			if (event.isComposing || event.repeat) return;
			const path = event.composedPath();
			const target = path[0];
			const plain = !event.altKey && !event.shiftKey && !event
				.ctrlKey && !event.metaKey;
			const alt = event.altKey && !event.shiftKey && !event
				.ctrlKey && !event.metaKey;
			let action;
			if ((plain && event.code === "F8") || (alt && event
					.code === "Slash")) action = togglePanel;
			else if (alt && event.code === "Period") action = () =>
				cycleProfile(-1);
			else if (alt && event.code === "Comma") action = () =>
				cycleProfile(1);
			else if (event.code === "F8" && event.altKey && event
				.shiftKey && !event.ctrlKey && !event.metaKey && !
				path.includes(panel) && !(
					target instanceof HTMLElement && (target
						.isContentEditable ||
						/^(INPUT|TEXTAREA|SELECT)$/.test(target
							.tagName)))) action = () => loadProfile(
				"Default");
			if (action) {
				event.preventDefault();
				event.stopImmediatePropagation();
				action();
			}
		}, true);
	}
	if (document.body) initialize();
	else document.addEventListener("DOMContentLoaded", initialize, {
		once: true
	});
})();
