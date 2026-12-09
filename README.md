# Vividness

Vividness is a userscript that lets you adjust brightness, contrast, saturation, color temperature, sharpness, and gamma for videos and (optionally) images.

## Keyboard shortcuts

- `F8` or `Alt+/`: show or hide the controls.
- `Alt+,`: switch to the next saved profile.
- `Alt+.`: switch to the previous saved profile.
- `Shift+Alt+F8`: switch to the Default profile, or reset adjustments to their default values if that profile is unavailable.

The next/previous profile shortcuts work while the panel is visible. Shortcuts are ignored while typing in editable fields. The panel's `Compatibility Mode` and `Show GUI on Fullscreen Video Mode` options can help with sites that apply their own media styles or use fullscreen video.

When the fullscreen GUI is enabled, it opens as a modal overlay so the controls can receive clicks and keyboard focus above a fullscreen video. Close it with the × button or `Esc` before using the underlying video controls.

`Work on Images` is enabled by default. Turn it off to apply Vividness to videos only.

Adjustment controls use zero-centered values from -100 to 100 (Gamma uses 0.00 to 3.00). Sliders use a cool-to-warm gradient in both modes. Enable `Extended Limits` to expand the controls. To customize a parameter's extended range, edit its `extendedMin` and `extendedMax` values in `CONTROL_CONFIG` in `Vividness.user.js` (for example, `brightness` is set to -500 through 500 and Gamma to 0.00 through 10.00). Saved profile names in the profile list include a summary of their property values.

## Built-in profiles

The built-in profiles provide starting points for common media-viewing preferences: `Default` (unmodified), `Balanced`, `Dim Viewing`, `Low Distraction`, `Soft Contrast`, `Lifted Shadows`, `Deep Contrast`, `Natural Color`, `Vivid (Mild)`, `Warm Media`, `Cool Media`, `Vivid Cool`, `Low Gamma`, `High Contrast`, and `Grayscale`. They leave sharpness unchanged and keep adjustments moderate except for the intentional grayscale preset. Choose a profile as a starting point and adjust it for the particular content and display.

These are CSS/SVG effects on videos and images, not monitor calibration: they cannot set panel luminance or accurately correct a display's white point, gamut, or tone response. There is no universally correct numeric combination; the presets use small adjustments as starting points to limit unwanted clipping, crushed shadows, and color shifts. In this script, brightness, contrast, and saturation values are percentages around a neutral multiplier of `1.00` (for example, `+10` means `1.10`); gamma `1.00` is neutral (values below 1 brighten midtones; values above 1 darken them), not a monitor's calibrated gamma target. Temperature is a relative red/blue shift, not a Kelvin setting. Strong adjustments can lose image detail or make color-critical content inaccurate. For color-critical work, use a calibrated display/workflow rather than a viewing preset. Screen comfort varies; adjust the physical display to suit room lighting rather than relying on these media-only filters.

Background: [W3C Filter Effects](https://www.w3.org/TR/filter-effects-1/) defines CSS filter effects, and [W3C SVG Filter Effects](https://www.w3.org/TR/SVG11/filters.html#feComponentTransferElement) describes component-transfer/gamma behavior. EIZO's articles on [monitor gamma](https://www.eizo.com/library/basics/lcd_display_gamma/) and [color temperature](https://www.eizo.com/library/basics/color_temperature_on_an_LCD_monitor/) explain why these properties affect image reproduction.

## Vividness GUI Colors:
	- GUI Background Color: #202523
	- Input Background Color: #2f3733 
	- Border Color: #5f6963