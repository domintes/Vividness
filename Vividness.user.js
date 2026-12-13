// ==UserScript==
// @name Vividness (Testo 1.5.0)
// @author Domintes
// @namespace https://github.com/Domintes
// @icon https://i.ibb.co/0yMPW52Q/icon-64.png
// @version 1.5.0
// @license MIT
// @match *://*/*
// @grant none
// @description Adjust media brightness, contrast, saturation, temperature, gamma and sharpness with optional quality preservation.
// @run-at document-idle
// ==/UserScript==
(function () {
	"use strict";
	const STORAGE_KEY = "vividness-settings-v1";
	const SETTINGS_VERSION = 4;
	const NS = "http://www.w3.org/2000/svg";
	const FILTER_ID = "vividness-filter";
	const TEMPORARY_PROFILE = "__vividness-temporary-profile__";
	// Here should be something like: VIVIDNESSSECTIONS
	const DEFAULT_SETTINGS = Object.freeze({
		brightness: 1,
		contrast: 1,
		saturate: 1,
		temperature: 1,
		sharpness: 1,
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
			steps: { off: 0.01, on: 0.05, ultimate: 0.01 },
			limits: { off: [0, 2], on: [0, 10], ultimate: [0, 255] },
			randomRange: [0.75, 1.25]
		},
		{
			key: "contrast",
			symbol: "◑",
			label: "Contrast",
			steps: { off: 0.01, on: 0.05, ultimate: 0.01 },
			limits: { off: [0, 2], on: [0, 10], ultimate: [0, 100] },
			randomRange: [0.8, 1.2]
		},
		{
			key: "saturate",
			symbol: "🎨︎",
			label: "Saturation",
			steps: { off: 0.01, on: 0.05, ultimate: 0.01 },
			limits: { off: [0, 2], on: [0, 10], ultimate: [0, 50] },
			randomRange: [0.75, 1.25]
		},
		{
			key: "temperature",
			symbol: "🌡︎",
			label: "Color Temperature",
			steps: { off: 0.01, on: 0.05, ultimate: 0.01 },
			limits: { off: [0.5, 1.5], on: [0, 5], ultimate: [0, 50] },
			randomRange: [0.9, 1.1]
		},
		{
			key: "gamma",
			symbol: "☣︎",
			label: "Gamma",
			steps: { off: 0.01, on: 0.01, ultimate: 0.0001 },
			limits: { off: [0.1, 3], on: [0.01, 10], ultimate: [0.0001, 100] },
			randomRange: [0.85, 1.15]
		},
		{
			key: "sharpness",
			symbol: "⛆",
			label: "Sharpness",
			steps: { off: 0.05, on: 0.1, ultimate: 0.1 },
			limits: { off: [0, 2], on: [-5, 10], ultimate: [-50, 50] },
			randomRange: [0.75, 1.25]
		}
    ];
	const preset = overrides => Object.freeze({
		...DEFAULT_SETTINGS,
		brightness: 1 + (overrides.brightness ?? 0) / 100,
		contrast: 1 + (overrides.contrast ?? 0) / 100,
		saturate: 1 + (overrides.saturate ?? 0) / 100,
		temperature: 1 + (overrides.temperature ?? 0) / 500,
		sharpness: 1 + (overrides.sharpness ?? 0) / 100,
		...Object.fromEntries(Object.entries(overrides).filter(([key]) =>
			!["brightness", "contrast", "saturate", "temperature",
				"sharpness"].includes(key)))
	});
	const BUILT_IN_PROFILES = Object.freeze({
		Defaultness: preset({}),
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
        "Cool Anime": preset({
			contrast: 72,
			saturate: -15,
			sharpness: 17,
            gamma: 0.85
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
	let limitMode = "off";
	let keepQuality = true;
	let customProfiles = Object.create(null);
	let currentProfile = "Defaultness";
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

	function defaultRandomnessSettings(mode = limitMode) {
		return Object.fromEntries(CONTROL_CONFIG.map(({
			key
		}) => {
			const [minimum, maximum] = CONTROL_CONFIG.find(item => item.key ===
				key).randomRange;
			return [key, {
				enabled: true,
				value: DEFAULT_SETTINGS[key],
				ranges: [{
					min: normalizeControlValue(key, minimum, mode),
					max: normalizeControlValue(key, maximum, mode)
				}]
			}];
		}));
	}

	function normalizeRandomnessSettings(saved, mode = limitMode,
		previousVersion = SETTINGS_VERSION) {
		const defaults = defaultRandomnessSettings(mode);
		if (!saved || typeof saved !== "object") return defaults;
		for (const {
			key
			}
			of CONTROL_CONFIG) {
			const source = saved[key];
			if (!source || typeof source !== "object") continue;
			const normalize = value => normalizeControlValue(key,
				previousVersion < SETTINGS_VERSION ? migrateOldValue(key,
					value, previousVersion) : value, mode);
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
				value: normalize(source.value ?? oldDefaultFor(key,
					previousVersion)),
				ranges: ranges.length ? ranges : defaults[key].ranges
			};
		}
		return defaults;
	}

	function updateRandomnessLimits(previousMode, nextMode) {
		for (const {
				key
			}
			of CONTROL_CONFIG) {
			const previous = getControlLimits(key, previousMode);
			const next = getControlLimits(key, nextMode);
			const config = randomnessSettings[key];
			config.ranges = config.ranges.map(range => {
				const wasFullRange = range.min === previous.min &&
					range.max === previous.max;
				if (wasFullRange) return { ...next };
				const min = normalizeControlValue(key, range.min, nextMode);
				const max = normalizeControlValue(key, range.max, nextMode);
				return { min: Math.min(min, max), max: Math.max(min, max) };
			});
			config.value = normalizeControlValue(key, config.value, nextMode);
		}
	}

	function getControlStep(key, mode = limitMode) {
		const control = CONTROL_CONFIG.find(item => item.key === key);
		return control.steps[mode];
	}

	function getControlLimits(key, mode = limitMode) {
		const control = CONTROL_CONFIG.find(item => item.key === key);
		const [min, max] = control.limits[mode];
		return { min, max };
	}

	function normalizeControlValue(key, value, mode = limitMode) {
		const { min, max } = getControlLimits(key, mode);
		const step = getControlStep(key, mode);
		const number = Number(value);
		if (!Number.isFinite(number)) return DEFAULT_SETTINGS[key];
		const snapped = min + Math.round((number - min) / step) * step;
		const decimals = step < 0.001 ? 4 : 2;
		return Number(Math.min(max, Math.max(min, snapped)).toFixed(decimals));
	}

	function clampSettings(values, mode = limitMode) {
		const result = {};
		for (const {
				key
			}
			of CONTROL_CONFIG) {
			result[key] = normalizeControlValue(key,
				values?.[key] ?? DEFAULT_SETTINGS[key], mode);
		}
		return result;
	}

	function allProfiles() {
		return {
			...BUILT_IN_PROFILES,
			...customProfiles
		};
	}

	function migrateOldValue(key, value, previousVersion) {
		let number = Number(value);
		if (!Number.isFinite(number)) return DEFAULT_SETTINGS[key];
		if (previousVersion < 2) {
			if (["brightness", "contrast", "saturate"].includes(key))
				number = (number - 1) * 100;
			else if (key === "sharpness") number *= 20;
		}
		if (["brightness", "contrast", "saturate"].includes(key))
			return 1 + number / 100;
		if (key === "temperature") return 1 + number / 500;
		if (key === "sharpness") return 1 + number / 100;
		return number;
	}

	function oldDefaultFor(key, previousVersion) {
		if (previousVersion >= SETTINGS_VERSION || key === "gamma") return 1;
		return previousVersion < 2 && ["brightness", "contrast",
			"saturate"].includes(key) ? 1 : 0;
	}

	function migrateOldProfile(profile, previousVersion) {
		return {
			...Object.fromEntries(CONTROL_CONFIG.map(({ key }) => [key,
				migrateOldValue(key, profile[key] ?? oldDefaultFor(key,
					previousVersion), previousVersion)]))
		};
	}

	function loadSavedState() {
		try {
			const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
			if (!saved || typeof saved !== "object") {
				randomnessSettings = defaultRandomnessSettings();
				return;
			}
			const previousVersion = Number(saved.settingsVersion) || 1;
			limitMode = ["off", "on", "ultimate"].includes(saved.limitMode) ?
				saved.limitMode : saved.extendedLimits === true ? "on" : "off";
			compatibilityMode = saved.compatibilityMode === true;
			workOnImages = saved.workOnImages !== false;
			keepQuality = saved.keepQuality !== false;
			randomnessSettings = normalizeRandomnessSettings(
				saved.randomnessSettings, limitMode, previousVersion);
			const source = saved.customProfiles ?? saved.profiles ?? {};
			for (const [name, profile] of Object.entries(source)) {
				if (!name || name === "Default" || !profile ||
					typeof profile !== "object") continue;
				const migrated = clampSettings(previousVersion < SETTINGS_VERSION ?
					migrateOldProfile(profile, previousVersion) : profile,
					"ultimate");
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
			const savedProfile = saved.currentProfile === "Default" ?
				"Defaultness" : saved.currentProfile;
			currentProfile = Object.hasOwn(profiles, savedProfile) ?
				savedProfile : "Defaultness";
			const savedSettings = saved.settingsVersion >= SETTINGS_VERSION ?
				saved.settings : saved.settings ? migrateOldProfile(
					saved.settings, previousVersion) : profiles[currentProfile];
			settings = clampSettings(savedSettings ?? profiles[currentProfile]);
			if (previousVersion < SETTINGS_VERSION ||
				saved.currentProfile === "Default" ||
				saved.extendedLimits !== undefined) saveState();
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
				limitMode,
				keepQuality,
				randomnessSettings
			}));
		} catch (error) {
			console.warn("[Vividness] Unable to save settings:", error);
		}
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
		if (settings.temperature !== 1) {
			const warmth = settings.temperature - 1;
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
		if (settings.sharpness < 1) {
			append("feGaussianBlur", {
				in: input,
				stdDeviation: (1 - settings.sharpness) * 2,
				edgeMode: "duplicate",
				result: "sharpness-output"
			});
		} else if (settings.sharpness > 1) {
			const amount = settings.sharpness - 1;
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
			if (settings[key] !== 1) filters.push(
				`${key}(${Math.max(0, settings[key])})`);
		}
		if (keepQuality || settings.temperature !== 1 || settings.gamma !==
			1 || settings.sharpness !== 1) filters.push(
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
		const decimals = key === "gamma" && limitMode === "ultimate" ? 4 : 2;
		return Number(value).toFixed(decimals);
	}
	const find = id => panelContent.getElementById(id);

	function updateControlValues() {
		for (const {
				key
			}
			of CONTROL_CONFIG) {
			const { min, max } = getControlLimits(key);
			const step = getControlStep(key);
			for (const suffix of ["range", "number"]) {
				const input = find(`${key}-${suffix}`);
				input.min = min;
				input.max = max;
				input.step = step;
				input.value = formatSettingValue(key, settings[key]);
			}
		}
	}

	function updateProfileOptions() {
		const select = find("vividness-profile");
		select.replaceChildren();
		for (const [name, profile] of Object.entries(allProfiles())) {
			const displayValues = clampSettings(profile);
			const option = document.createElement("option");
			option.value = name;
			option.textContent = `${name} ┃ ${CONTROL_CONFIG.map(({ key, symbol }) => `${symbol}∶${formatSettingValue(key, displayValues[key])}`).join(" │")}`;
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
		const step = getControlStep(key);
		const ranges = randomnessSettings[key].ranges.slice()
			.sort((left, right) => left.min - right.min);
		const merged = [];
		for (const range of ranges) {
			const previous = merged[merged.length - 1];
			if (previous && range.min <= previous.max + step) {
				previous.max = Math.max(previous.max, range.max);
			} else {
				merged.push({
					...range
				});
			}
		}
		const counts = merged.map(range => Math.floor((range.max -
			range.min) / step + 1e-7) + 1);
		let choice = Math.floor(Math.random() * counts.reduce((sum,
			count) => sum + count, 0));
		for (let index = 0; index < merged.length; index++) {
			if (choice < counts[index]) return normalizeControlValue(key,
				merged[index].min + choice * step);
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
		loadProfile("Defaultness");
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
:host { color-scheme:dark; font:13px/1.35 "Tektur",system-ui,sans-serif; pointer-events:auto!important; }
* { box-sizing:border-box; } .vividness-slider-input { background-color: #b6d47c37; background: #4c583d2b !important;
    border-radius: 25px;
    height: 9px;
    border: 1px solid #b6d47c4a;}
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
.panel.mode-off .control input[type=range] { --range-track:#62836e; }
.panel.mode-on .control input[type=range] { --range-track:linear-gradient(90deg,#62836e,#8fbf8a 48%,#c6d878); }
.panel.mode-ultimate .control input[type=range] { --range-track:repeating-linear-gradient(90deg,#62836e 0%,#8fbf8a 9%,#8fbf8a 10%,#a8c978 19%,#a8c978 20%); }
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
.profile-row select { font-size:15px; font-weight:600; }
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
.mode-toggle { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:6px; }
.mode-toggle button { padding:6px 3px; }
.mode-toggle button[aria-pressed=true] { color:#202523; background:#b6d47c; border-color:#b6d47c; font-weight:700; }
.panel.mode-on .control,.panel.mode-ultimate .control { grid-template-columns:minmax(0,1fr) 60px 28px; gap:5px 8px; padding:5px 0; }
.panel.mode-on .control .label,.panel.mode-ultimate .control .label { grid-column:1; grid-row:1; }
.panel.mode-on .control input[type=number],.panel.mode-ultimate .control input[type=number] { grid-column:2; grid-row:1; }
.panel.mode-on .control .reset,.panel.mode-ultimate .control .reset { grid-column:3; grid-row:1; }
.panel.mode-on .control input[type=range],.panel.mode-ultimate .control input[type=range] { grid-column:1/-1; grid-row:2; }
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
		const createcreateVividnessSection = (title, id, expanded = true) => {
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
				label
			}
			of CONTROL_CONFIG) {
			const step = getControlStep(key);
			const row = create("div", {
				class: "control"
			});
			const range = create("input", {
				id: `${key}-range`,
				type: "range",
				class: "vividness-slider-input",
				step
			});
			const number = create("input", {
				id: `${key}-number`,
				type: "number",
				step: getControlStep(key),
				"aria-label": `${label} value`
			});
			const reset = create("button", {
				class: "reset",
				id: `${key}-reset`,
				type: "button",
				title: `Reset ${label} to default`,
				"aria-label": `Reset ${label} to default`
			}, "⭯");
			const update = (value, normalize = false) => {
				if (value === "" || !Number.isFinite(Number(value)))
					return false;
				settings[key] = normalizeControlValue(key, value);
				range.value = settings[key];
				if (normalize) number.value = formatSettingValue(key,
					settings[key]);
				scheduleRender();
				scheduleSave();
				return true;
			};
			range.addEventListener("input", () => update(range.value,
			true));
			number.addEventListener("change", () => {
				update(number.value, true);
				number.value = formatSettingValue(key, settings[key]);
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
		createcreateVividnessSection("Vividness Parameters",
			"vividness-parameters").append(rows);

		const modeBody = createcreateVividnessSection("Extendelimitness",
			"vividness-limit-mode", false);
		const modeToggle = create("div", {
			class: "mode-toggle",
			role: "group",
			"aria-label": "Extendelimitness mode"
		});
		const modeButtons = new Map();
		for (const [mode, label] of [["off", "Off"], ["on", "On"],
				["ultimate", "Ultimate"]]) {
			const button = create("button", {
				type: "button",
				"aria-pressed": String(limitMode === mode)
			}, label);
			button.addEventListener("click", () => {
				if (limitMode === mode) return;
				const previousMode = limitMode;
				limitMode = mode;
				updateRandomnessLimits(previousMode, limitMode);
				settings = clampSettings(settings);
				panel.classList.remove("mode-off", "mode-on", "mode-ultimate");
				panel.classList.add(`mode-${limitMode}`);
				for (const [buttonMode, modeButton] of modeButtons)
					modeButton.setAttribute("aria-pressed", String(
						buttonMode === limitMode));
				updateControlValues();
				updateProfileOptions();
				updateRandomnessControls();
				scheduleRender();
				saveState();
			});
			modeButtons.set(mode, button);
			modeToggle.append(button);
		}
		modeBody.append(modeToggle);

		const randomnessSettingsBody = createcreateVividnessSection("Randomness Settings",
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
				label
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
			const normalizeRandomizationValue = value =>
				normalizeControlValue(key, value);
			const renderRandomizationParameterRow = () => {
				const parameterRandomization = randomnessSettings[key];
				const limits = getRandomizationLimits();
				const step = getControlStep(key);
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
							class: "vividness-slider-input vividness-randomizer-range-minimum",
							"aria-label": `${label} range ${index + 1} minimum`
						});
						const maximumRangeInput = create("input", {
							type: "range",
							min: limits.min,
							max: limits.max,
							step,
							class: "vividness-slider-input vividness-randomizer-range-maximum",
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
						class: "vividness-slider-input",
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
					fixedValueInput.addEventListener("change", () => {
						setFixedRandomizationValue(fixedValueInput.value);
						fixedValueInput.value = formatSettingValue(key,
							parameterRandomization.value);
					});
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
				const [defaultMin, defaultMax] = CONTROL_CONFIG.find(item =>
					item.key === key).randomRange;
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

		const profileBody = createcreateVividnessSection("Vividness Profiles",
			"vividness-current-profile");
		profileBody.append(create("label", {
			class: "profile-label",
			for: "vividness-profile"
		}, "Current Active Profile (Alt+R: Defaultness)"));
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
		createcreateVividnessSection ("Vividness Options",
			"vividness-options").append(checks);

		const profileActionsBody = createcreateVividnessSection (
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
		panel.classList.add(`mode-${limitMode}`);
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

	function isEditableTarget(target) {
		return target instanceof HTMLElement && (target.isContentEditable ||
			/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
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
			if (isEditableTarget(target)) return;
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
			else if (alt && event.code === "KeyR") action = () =>
				loadProfile("Defaultness");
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
