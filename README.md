# Vividness

Vividness is a userscript that lets you adjust brightness, contrast, saturation, color temperature, sharpness, and gamma for videos and (optionally) images.

## Keyboard shortcuts

- `F8` or `Alt+/`: show or hide the controls.
- `Alt+,`: switch to the next saved profile.
- `Alt+.`: switch to the previous saved profile.
- `Alt+R`: switch to the neutral `Defaultness` profile.
- `Alt+M`: generate a randomized temporary profile.

The next/previous profile shortcuts work while the panel is visible. Shortcuts are ignored while typing in editable fields. The panel's `Compatibility Mode` and `Work on Images` options can help with sites that apply their own media styles or use fullscreen video.

When the fullscreen GUI is enabled, it opens as a modal overlay so the controls can receive clicks and keyboard focus above a fullscreen video. Close it with the × button or `Esc` before using the underlying video controls.

`Work on Images` is enabled by default. Turn it off to apply Vividness to videos only.

Adjustment controls use normalized multiplier values, with `1.00` neutral for every parameter. The collapsible `Extendelimitness` section selects Off, On, or Ultimate ranges; sliders, numeric fields, profiles, and Randomness all follow the selected mode. Numeric entries are committed when editing ends so intermediate text such as a minus sign or decimal point is not overwritten. The UI uses Tektur when it is available locally, with system font fallbacks and no external font request.

## Built-in profiles

The built-in profiles provide starting points for common media-viewing preferences, including `Defaultness` (neutral), `Shadow Recovery`, `Dim Viewing`, `Low Distraction`, `Soft Contrast`, `Vivid Mild`, `Warm Media`, `Cool Media`, `High Contrast`, and `Grayscale`. Choose a profile as a starting point and adjust it for the particular content and display.

These are CSS/SVG effects on videos and images, not monitor calibration: they cannot set panel luminance or accurately correct a display's white point, gamut, or tone response. Gamma `1.00` is neutral (values below 1 brighten midtones; values above 1 darken them), not a monitor's calibrated gamma target. Color Temperature is a normalized relative red/blue shift, not a Kelvin setting. Strong adjustments can lose image detail or make color-critical content inaccurate. For color-critical work, use a calibrated display/workflow rather than a viewing preset. Screen comfort varies; adjust the physical display to suit room lighting rather than relying on these media-only filters.

Background: [W3C Filter Effects](https://www.w3.org/TR/filter-effects-1/) defines CSS filter effects, and [W3C SVG Filter Effects](https://www.w3.org/TR/SVG11/filters.html#feComponentTransferElement) describes component-transfer/gamma behavior. EIZO's articles on [monitor gamma](https://www.eizo.com/library/basics/lcd_display_gamma/) and [color temperature](https://www.eizo.com/library/basics/color_temperature_on_an_LCD_monitor/) explain why these properties affect image reproduction.

## Vividness GUI Colors:
	- GUI Background Color: #202523
	- Input Background Color: #2f3733 
	- Border Color: #5f6963