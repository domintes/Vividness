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
	const TEMPORARY_PROFILE = "__vividness-temporary-profile__";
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
	let randomnessSettings = defaultRandomnessSettings();
	const randomizationParameterRowRenderers = new Map();
	let panel, panelContent, observer;
	let panelOpen = false,
		panelModal = false;
	let renderFrame = 0,
		saveTimer = 0;
	let activeFilter = "";
	const media = new Set();
	const roots = new Map();
	const originalFilters = new WeakMap();

	function defaultRandomnessSettings(extended = extendedLimits) {
		return Object.fromEntries(CONTROL_CONFIG.map(({
			key
		}) => {
			const {
				min,
				max
			} = getControlLimits(key, extended);
			return [key, {
				enabled: true,
				value: DEFAULT_SETTINGS[key],
				ranges: [{
					min,
					max
				}]
			}];
		}));
	}

	function normalizeRandomnessSettings(saved) {
		const defaults = defaultRandomnessSettings();
		if (!saved || typeof saved !== "object") return defaults;
		for (const {
				key,
				step
			}
			of CONTROL_CONFIG) {
			const source = saved[key];
			if (!source || typeof source !== "object") continue;
			const {
				min,
				max
			} = getControlLimits(key);
			const normalize = value => {
				const number = Number(value);
				if (!Number.isFinite(number)) return min;
				const snapped = min + Math.round((number - min) / step) * step;
				return Number(Math.min(max, Math.max(min, snapped)).toFixed(2));
			};
			const ranges = Array.isArray(source.ranges) ? source.ranges
				.slice(0, 3).map(range => {
					const first = normalize(range?.min);
					const second = normalize(range?.max);
					return {
						min: Math.min(first, second),
						max: Math.max(first, second)
					};
				}) : [];
			defaults[key] = {
				enabled: source.enabled !== false,
				value: Math.min(max, Math.max(min, Number.isFinite(Number(
					source.value)) ? Number(source.value) : DEFAULT_SETTINGS[
					key])),
				ranges: ranges.length ? ranges : defaults[key].ranges
			};
		}
		return defaults;
	}

	function updateRandomnessLimits(previousExtended, nextExtended) {
		for (const {
				key,
				step
			}
			of CONTROL_CONFIG) {
			const previous = getControlLimits(key, previousExtended);
			const next = getControlLimits(key, nextExtended);
			const config = randomnessSettings[key];
			config.ranges = config.ranges.map(range => {
				const wasFullRange = range.min === previous.min &&
					range.max === previous.max;
				if (wasFullRange) return {
					min: next.min,
					max: next.max
				};
				const normalize = value => {
					const clamped = Math.min(next.max, Math.max(next.min,
						value));
					return Number((next.min + Math.round((clamped - next
						.min) / step) * step).toFixed(2));
				};
				const min = normalize(range.min);
				const max = normalize(range.max);
				return {
					min: Math.min(min, max),
					max: Math.max(min, max)
				};
			});
			config.value = Math.min(next.max, Math.max(next.min, config.value));
		}
	}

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
			if (!saved || typeof saved !== "object") {
				randomnessSettings = defaultRandomnessSettings();
				return;
			}
			extendedLimits = saved.extendedLimits === true;
			compatibilityMode = saved.compatibilityMode === true;
			workOnImages = saved.workOnImages !== false;
			keepQuality = saved.keepQuality !== false;
			randomnessSettings = normalizeRandomnessSettings(saved.randomnessSettings);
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
				keepQuality,
				randomnessSettings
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
			option.textContent = `${name} ┃ ${CONTROL_CONFIG.map(({ key, symbol }) => `${symbol}∶${formatSettingValue(key, profile[key])}`).join(" │")}`;
			select.append(option);
		}
		if (currentProfile === TEMPORARY_PROFILE) {
			const option = document.createElement("option");
			option.value = TEMPORARY_PROFILE;
			option.textContent = "Temporary Profile (not saved)";
			select.append(option);
		}
		select.value = currentProfile;
		find("vividness-delete-profile")
			.disabled = !Object.hasOwn(customProfiles, currentProfile);
	}

	function randomValueFor(key) {
		const control = CONTROL_CONFIG.find(item => item.key === key);
		const ranges = randomnessSettings[key].ranges.slice()
			.sort((left, right) => left.min - right.min);
		const merged = [];
		for (const range of ranges) {
			const previous = merged[merged.length - 1];
			if (previous && range.min <= previous.max + control.step) {
				previous.max = Math.max(previous.max, range.max);
			} else {
				merged.push({
					...range
				});
			}
		}
		const counts = merged.map(range => Math.floor((range.max -
			range.min) / control.step + 1e-7) + 1);
		let choice = Math.floor(Math.random() * counts.reduce((sum,
			count) => sum + count, 0));
		for (let index = 0; index < merged.length; index++) {
			if (choice < counts[index]) return Number((merged[index].min +
				choice * control.step).toFixed(2));
			choice -= counts[index];
		}
		return merged[0].min;
	}

	function randomizeTemporaryProfile() {
		const randomized = {};
		for (const {
				key
			}
			of CONTROL_CONFIG) {
			const randomization = randomnessSettings[key];
			randomized[key] = randomization.enabled ? randomValueFor(key) :
				randomization.value;
		}
		settings = clampSettings(randomized);
		currentProfile = TEMPORARY_PROFILE;
		updateControlValues();
		updateProfileOptions();
		scheduleRender();
		saveState();
	}

	function updateRandomnessControls() {
		for (const render of randomizationParameterRowRenderers.values()) render();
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
		const name = input.value.trim() || (currentProfile ===
			TEMPORARY_PROFILE ? "Temporary Profile" : currentProfile);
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
:host { color-scheme:dark; font:13px/1.35 system-ui,sans-serif; pointer-events:auto!important; }
* { box-sizing:border-box; }
.panel { width:430px; max-width:calc(100vw - 32px); max-height:calc(100vh - 40px); overflow:auto; padding:14px; color:#f4f4f2; background:#202523; border:1px solid #59615c; border-radius:8px; box-shadow:0 8px 28px #0008; }
header,.profile-row,.profile-actions { display:flex; align-items:center; gap:8px; }
header { justify-content:space-between; margin-bottom:12px; font-size:15px; font-weight:650; }
button,select,input[type=number],input[type=text] { min-height:28px; color:inherit; background:#303733; border:1px solid #606963; border-radius:4px; font:inherit; }
button { padding:4px 8px; cursor:pointer; }
button:disabled { opacity:.45; cursor:default; }
.vividness-close-button { font-size:18px; color:#ff5353b7; background:#ff53531a; border:1px solid #ff535338; transition:all .3s; }
.vividness-close-button:hover { color:#ff5353e7; background:#ff535348; border-color:#ff53539c; }
.vividness-section { border-top:1px solid #4a524d; border-bottom:1px solid #4a524d; margin:10px 0; padding:0 0 8px; }
.section-heading { margin:0; }
.section-toggle { display:flex; align-items:center; width:100%; gap:7px; padding:7px 0; border:0; background:transparent; font-weight:650; text-align:left; }
.section-arrow { color:#b6d47c; }
.section-title { flex:1; }
.control { display:grid; grid-template-columns:118px minmax(50px,1fr) 54px 28px; align-items:center; gap:8px; min-height:32px; }
input[type=range] { width:100%; height:18px; appearance:none; background:transparent; margin:0; }
.control input[type=range]::-webkit-slider-runnable-track { height:6px; background:var(--range-track); border-radius:999px; }
.control input[type=range]::-moz-range-track { height:6px; background:var(--range-track); border-radius:999px; }
input[type=range]::-webkit-slider-thumb { width:14px; height:14px; margin-top:-4px; appearance:none; background:#b6d47c; border:2px solid #202523; border-radius:50%; }
input[type=range]::-moz-range-thumb { width:14px; height:14px; background:#b6d47c; border:2px solid #202523; border-radius:50%; }
input[type=number] { width:54px; padding:3px 5px; }
.reset { width:28px; padding:3px 0; }
.vividness-checkbox-item { display:flex; align-items:center; gap:8px; padding:4px 0; margin:0; }
.vividness-checkbox-item input,.vividness-randomizer-toggle-label input { accent-color:#b6d47c; }
.vividness-checkbox-items-section { margin:0; }
.profile-label { display:block; margin:0 0 4px; font-size:11px; color:#b9c2bc; }
.profile-row { padding-bottom:7px; }
select { min-width:0; flex:1; padding:3px 6px; }
.profile-actions { margin-top:2px; }
.profile-actions input[type=text] { min-width:0; flex:1; padding:4px 7px; }
.vividness-randomizer-generate-button { width:100%; margin:0 0 8px; font-weight:650; }
.vividness-randomizer-parameter-row { display:grid; grid-template-columns:22px 82px minmax(0,1fr) 28px 28px; align-items:start; gap:6px; padding:5px 0; border-top:1px solid #343c37; }
.vividness-randomizer-toggle-label { display:flex; justify-content:center; padding-top:5px; }
.vividness-randomizer-parameter-label { padding-top:5px; }
.vividness-randomizer-range-controls { min-width:0; }
.vividness-randomizer-interval-row { display:grid; grid-template-columns:42px minmax(34px,1fr) 42px 22px; align-items:center; gap:3px; min-height:30px; }
.vividness-randomizer-interval-row input[type=number] { width:42px; min-height:25px; padding:2px 3px; text-align:center; font-size:11px; }
.vividness-randomizer-interval-track { position:relative; height:22px; min-width:0; --range-color:#69a982; }
.vividness-randomizer-interval-track::before { content:""; position:absolute; top:8px; left:var(--range-start,0%); width:var(--range-size,100%); height:6px; border-radius:999px; background:var(--range-color); opacity:.8; }
.vividness-randomizer-interval-track input[type=range] { position:absolute; inset:2px 0 auto; z-index:2; height:18px; pointer-events:none; }
.vividness-randomizer-interval-track input[type=range]::-webkit-slider-runnable-track { height:6px; background:transparent; }
.vividness-randomizer-interval-track input[type=range]::-moz-range-track { height:6px; background:transparent; }
.vividness-randomizer-interval-track input[type=range]::-webkit-slider-thumb { pointer-events:auto; background:var(--range-color); }
.vividness-randomizer-interval-track input[type=range]::-moz-range-thumb { pointer-events:auto; background:var(--range-color); }
.vividness-randomizer-interval-track .vividness-randomizer-range-minimum { z-index:3; }
.vividness-randomizer-remove-range-button,.vividness-randomizer-add-range-button,.vividness-randomizer-reset-button { min-width:22px; width:22px; padding:2px 0; }
.vividness-randomizer-add-range-button { margin-top:2px; }
.vividness-randomizer-fixed-value-controls { display:flex; align-items:center; gap:5px; min-width:0; }
.vividness-randomizer-fixed-value-controls input[type=range] { flex:1; --range-track:#62836e; }
.vividness-randomizer-fixed-value-controls input[type=range]::-webkit-slider-runnable-track { height:6px; background:#62836e; border-radius:999px; }
.vividness-randomizer-fixed-value-controls input[type=range]::-moz-range-track { height:6px; background:#62836e; border-radius:999px; }
.vividness-randomizer-fixed-value-controls input[type=range]::-webkit-slider-thumb,.vividness-randomizer-fixed-value-controls input[type=range]::-moz-range-thumb { background:#62836e; }
.vividness-randomizer-fixed-value-controls input[type=number] { width:48px; }
.vividness-randomizer-parameter-row-disabled .vividness-randomizer-parameter-label { color:#9ca8a0; }
@media(max-width:450px) { .panel { width:calc(100vw - 24px); } .control { grid-template-columns:102px minmax(40px,1fr) 54px 28px; gap:6px; } .vividness-randomizer-parameter-row { grid-template-columns:20px 72px minmax(0,1fr) 22px 22px; gap:4px; } .vividness-randomizer-interval-row { grid-template-columns:38px minmax(25px,1fr) 38px 20px; gap:2px; } .vividness-randomizer-interval-row input[type=number] { width:38px; font-size:10px; } input[type=number]::-webkit-inner-spin-button,input[type=number]::-webkit-outer-spin-button { appearance:none; margin:0; } }
`);

		const section = create("section", {
			class: "panel",
			"aria-label": "Vividness controls"
		});
		const header = create("header", {
			class: "panel-header"
		});
		const close = create("button", {
			class: "vividness-close-button",
			id: "vividness-close",
			type: "button",
			"aria-label": "Close",
			title: "Close"
		}, "✗");
		header.append(create("span", {}, "Vividness"), close);
		section.append(header);
		const makeCollapsibleSection = (title, id, expanded = true) => {
			const container = create("section", {
				class: "vividness-section"
			});
			const heading = create("h3", {
				class: "section-heading"
			});
			const toggle = create("button", {
				class: "section-toggle",
				type: "button",
				"aria-expanded": String(expanded),
				"aria-controls": `${id}-content`
			});
			const leftArrow = create("span", {
				class: "section-arrow",
				"aria-hidden": "true"
			}, expanded ? "▼" : "▲");
			const titleText = create("span", {
				class: "section-title"
			}, title);
			const rightArrow = create("span", {
				class: "section-arrow",
				"aria-hidden": "true"
			}, expanded ? "▼" : "▲");
			toggle.append(leftArrow, titleText, rightArrow);
			heading.append(toggle);
			const body = create("div", {
				class: "section-content",
				id: `${id}-content`
			});
			body.hidden = !expanded;
			toggle.addEventListener("click", () => {
				body.hidden = !body.hidden;
				toggle.setAttribute("aria-expanded", String(!body.hidden));
				leftArrow.textContent = body.hidden ? "▲" : "▼";
				rightArrow.textContent = body.hidden ? "▲" : "▼";
			});
			container.append(heading, body);
			section.append(container);
			return body;
		};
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
		makeCollapsibleSection("Vividness Parameters",
			"vividness-parameters").append(rows);

		const randomnessSettingsBody = makeCollapsibleSection("Randomness Settings",
			"vividness-randomness", false);
		const generateTemporaryProfileButton = create("button", {
			class: "vividness-randomizer-generate-button",
			id: "vividness-randomize",
			type: "button",
			title: "Generate a temporary profile (Alt+M)"
		}, "🎲 Randomize (Alt+M)");
		generateTemporaryProfileButton.addEventListener("click",
			randomizeTemporaryProfile);
		randomnessSettingsBody.append(generateTemporaryProfileButton);
		for (const {
				key,
				symbol,
				label,
				step
			}
			of CONTROL_CONFIG) {
			const randomizerParameterRow = create("div", {
				class: "vividness-randomizer-parameter-row"
			});
			const randomizationToggleLabel = create("label", {
				class: "vividness-randomizer-toggle-label",
				title: `Include ${label} in randomization`
			});
			const randomizationToggle = create("input", {
				type: "checkbox",
				"aria-label": `Randomize ${label}`
			});
			randomizationToggle.checked = randomnessSettings[key].enabled;
			randomizationToggleLabel.append(randomizationToggle);
			const parameterLabel = create("span", {
				class: "vividness-randomizer-parameter-label"
			}, `${symbol} ${label}`);
			const randomizationRangeControls = create("div", {
				class: "vividness-randomizer-range-controls"
			});
			const addRangeButton = create("button", {
				class: "vividness-randomizer-add-range-button",
				type: "button",
				title: `Add another interval for ${label}`,
				"aria-label": `Add another interval for ${label}`
			}, "+");
			const resetRandomizationButton = create("button", {
				class: "vividness-randomizer-reset-button",
				type: "button",
				title: `Reset ${label} randomness to its default range`,
				"aria-label": `Reset ${label} randomness to its default range`
			}, "⭯");
			const getRandomizationLimits = () => getControlLimits(key);
			const normalizeRandomizationValue = value => {
				const limits = getRandomizationLimits();
				const numericValue = Number(value);
				if (!Number.isFinite(numericValue)) return limits.min;
				const snappedValue = limits.min + Math.round((numericValue - limits
					.min) / step) * step;
				return Number(Math.min(limits.max, Math.max(limits.min,
					snappedValue)).toFixed(2));
			};
			const renderRandomizationParameterRow = () => {
				const parameterRandomization = randomnessSettings[key];
				const limits = getRandomizationLimits();
				randomizerParameterRow.classList.toggle(
					"vividness-randomizer-parameter-row-disabled",
					!parameterRandomization.enabled);
				randomizationToggle.checked = parameterRandomization.enabled;
				randomizationRangeControls.replaceChildren();
				if (parameterRandomization.enabled) {
					parameterRandomization.ranges.forEach((range, index) => {
						const intervalRow = create("div", {
							class: "vividness-randomizer-interval-row"
						});
						const minimumValueInput = create("input", {
							type: "number",
							min: limits.min,
							max: limits.max,
							step,
							"aria-label": `${label} range ${index + 1} minimum`
						});
						const maximumValueInput = create("input", {
							type: "number",
							min: limits.min,
							max: limits.max,
							step,
							"aria-label": `${label} range ${index + 1} maximum`
						});
						const intervalTrack = create("div", {
							class: "vividness-randomizer-interval-track"
						});
						const intervalColor = ["#69a982", "#73a9c2", "#c29373"][index];
						intervalTrack.style.setProperty("--range-color", intervalColor);
						const minimumRangeInput = create("input", {
							type: "range",
							min: limits.min,
							max: limits.max,
							step,
							class: "vividness-randomizer-range-minimum",
							"aria-label": `${label} range ${index + 1} minimum`
						});
						const maximumRangeInput = create("input", {
							type: "range",
							min: limits.min,
							max: limits.max,
							step,
							class: "vividness-randomizer-range-maximum",
							"aria-label": `${label} range ${index + 1} maximum`
						});
						const syncIntervalInputs = () => {
							minimumRangeInput.value = range.min;
							maximumRangeInput.value = range.max;
							minimumValueInput.value = formatSettingValue(key,
								range.min);
							maximumValueInput.value = formatSettingValue(key,
								range.max);
							const limitSpan = limits.max - limits.min || 1;
							intervalTrack.style.setProperty("--range-start",
								`${(range.min - limits.min) / limitSpan * 100}%`);
							intervalTrack.style.setProperty("--range-size",
								`${(range.max - range.min) / limitSpan * 100}%`);
						};
						const updateRangeEndpoint = (isMinimumEndpoint,
							endpointValue) => {
							if (endpointValue === "" || !Number.isFinite(Number(
									endpointValue))) return;
							const nextValue = normalizeRandomizationValue(endpointValue);
							if (isMinimumEndpoint) range.min = nextValue;
							else range.max = nextValue;
							if (range.min > range.max) [range.min, range
								.max] = [range.max, range.min];
							syncIntervalInputs();
							scheduleSave();
						};
						minimumRangeInput.addEventListener("input", () =>
							updateRangeEndpoint(true, minimumRangeInput.value));
						maximumRangeInput.addEventListener("input", () =>
							updateRangeEndpoint(false, maximumRangeInput.value));
						minimumValueInput.addEventListener("input", () =>
							updateRangeEndpoint(true, minimumValueInput.value));
						maximumValueInput.addEventListener("input", () =>
							updateRangeEndpoint(false, maximumValueInput.value));
						for (const endpointInput of [minimumValueInput,
								maximumValueInput])
							endpointInput.addEventListener("change", () => {
								updateRangeEndpoint(endpointInput ===
									minimumValueInput, endpointInput.value);
								endpointInput.value = formatSettingValue(key,
									endpointInput === minimumValueInput ? range.min :
									range.max);
							});
						syncIntervalInputs();
						intervalTrack.append(minimumRangeInput, maximumRangeInput);
						intervalRow.append(minimumValueInput, intervalTrack,
							maximumValueInput);
						if (index > 0) {
							const removeRangeButton = create("button", {
								class: "vividness-randomizer-remove-range-button",
								type: "button",
								title: `Remove ${label} range ${index + 1}`,
								"aria-label": `Remove ${label} range ${index + 1}`
							}, "−");
							removeRangeButton.addEventListener("click", () => {
								parameterRandomization.ranges.splice(index, 1);
								renderRandomizationParameterRow();
								scheduleSave();
							});
							intervalRow.append(removeRangeButton);
						} else {
							intervalRow.append(create("span"));
						}
						randomizationRangeControls.append(intervalRow);
					});
					addRangeButton.disabled = parameterRandomization.ranges.length >= 3;
					addRangeButton.title = parameterRandomization.ranges.length >= 3 ?
						"Maximum of 3 ranges" :
						`Add range ${parameterRandomization.ranges.length + 1} for ${label}`;
				} else {
					const fixedValueControls = create("div", {
						class: "vividness-randomizer-fixed-value-controls"
					});
					const fixedValueSlider = create("input", {
						type: "range",
						min: limits.min,
						max: limits.max,
						step,
						"aria-label": `Fixed ${label} value`
					});
					fixedValueSlider.style.setProperty("--range-track", "#62836e");
					const fixedValueInput = create("input", {
						type: "number",
						min: limits.min,
						max: limits.max,
						step,
						"aria-label": `Fixed ${label} value`
					});
					fixedValueSlider.value = parameterRandomization.value;
					fixedValueInput.value = formatSettingValue(key,
						parameterRandomization.value);
					const setFixedRandomizationValue = nextValue => {
						if (nextValue === "" || !Number.isFinite(Number(nextValue)))
							return;
						parameterRandomization.value =
							normalizeRandomizationValue(nextValue);
						fixedValueSlider.value = parameterRandomization.value;
						fixedValueInput.value = formatSettingValue(key,
							parameterRandomization.value);
						scheduleSave();
					};
					fixedValueSlider.addEventListener("input", () =>
						setFixedRandomizationValue(fixedValueSlider.value));
					fixedValueInput.addEventListener("input", () =>
						setFixedRandomizationValue(fixedValueInput.value));
					fixedValueInput.addEventListener("change", () =>
						setFixedRandomizationValue(fixedValueInput.value));
					fixedValueControls.append(fixedValueSlider, fixedValueInput);
					randomizationRangeControls.append(fixedValueControls);
					addRangeButton.disabled = true;
				}
			};
			randomizationToggle.addEventListener("change", () => {
				randomnessSettings[key].enabled = randomizationToggle.checked;
				renderRandomizationParameterRow();
				scheduleSave();
			});
			addRangeButton.addEventListener("click", () => {
				const parameterRandomization = randomnessSettings[key];
				if (parameterRandomization.ranges.length >= 3) return;
				const limits = getRandomizationLimits();
				const midpoint = normalizeRandomizationValue((limits.min +
					limits.max) / 2);
				parameterRandomization.ranges.push({
					min: midpoint,
					max: midpoint
				});
				renderRandomizationParameterRow();
				scheduleSave();
			});
			resetRandomizationButton.addEventListener("click", () => {
				const defaultMin = key === "gamma" ? 0.75 : -25;
				const defaultMax = key === "gamma" ? 1.25 : 25;
				randomnessSettings[key] = {
					enabled: true,
					value: DEFAULT_SETTINGS[key],
					ranges: [{
						min: normalizeRandomizationValue(defaultMin),
						max: normalizeRandomizationValue(defaultMax)
					}]
				};
				renderRandomizationParameterRow();
				scheduleSave();
			});
			randomizerParameterRow.append(randomizationToggleLabel,
				parameterLabel, randomizationRangeControls, addRangeButton,
				resetRandomizationButton);
			randomnessSettingsBody.append(randomizerParameterRow);
			randomizationParameterRowRenderers.set(key,
				renderRandomizationParameterRow);
			renderRandomizationParameterRow();
		}

		const profileBody = makeCollapsibleSection("Vividness Profiles",
			"vividness-current-profile");
		profileBody.append(create("label", {
			class: "profile-label",
			for: "vividness-profile"
		}, "Current Active Profile"));
		const profileRow = create("div", {
			class: "profile-row"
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
		profileBody.append(profileRow);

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
		makeCollapsibleSection("Vividness Options",
			"vividness-options").append(checks);

		const settingsBody = makeCollapsibleSection("Vividness Settings",
			"vividness-settings");
		settingsBody.append(checkbox("vividness-extended-limits",
			"Extended Limits", extendedLimits, value => {
				const previousExtended = extendedLimits;
				extendedLimits = value;
				updateRandomnessLimits(previousExtended, value);
				settings = clampSettings(settings);
				updateControlValues();
				updateRandomnessControls();
				scheduleRender();
				saveState();
			}, "vividness-extended-limits-input"));

		const profileActionsBody = makeCollapsibleSection(
			"Add New User Profile", "vividness-add-user-profile");
		const actions = create("div", {
			class: "profile-actions"
		});
		const nameLabel = create("label", {
			class: "profile-label",
			for: "vividness-profile-name"
		}, "New Profile Name");
		const name = create("input", {
			id: "vividness-profile-name",
			type: "text",
			maxlength: 40,
			placeholder: "New Profile Name",
			"aria-label": "New Profile Name"
		});
		const save = create("button", {
			id: "vividness-save-profile",
			type: "button"
		}, "Save");
		name.addEventListener("input", () => name.setCustomValidity(""));
		save.addEventListener("click", saveProfile);
		actions.append(name, save);
		profileActionsBody.append(nameLabel, actions);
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
		for (const type of ["keydown", "keypress", "keyup"]) {
			window.addEventListener(type, event => {
				if (event.composedPath().includes(find(
						"vividness-profile-name")))
					event.stopImmediatePropagation();
			}, true);
		}
		window.addEventListener("keydown", event => {
			if (event.isComposing || event.repeat) return;
			const path = event.composedPath();
			const target = path[0];
			if (target === find("vividness-profile-name")) return;
			const plain = !event.altKey && !event.shiftKey && !event
				.ctrlKey && !event.metaKey;
			const alt = event.altKey && !event.shiftKey && !event
				.ctrlKey && !event.metaKey;
			let action;
			if ((plain && event.code === "F8") || (alt && event
					.code === "Slash")) action = togglePanel;
			else if (alt && event.code === "KeyM") action =
				randomizeTemporaryProfile;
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
