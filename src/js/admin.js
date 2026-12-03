/** @jsxRuntime classic */
/** @jsx createElement */
import { createElement, createRoot, useEffect, useMemo, useState } from '@wordpress/element';
import { Button, Card, CardBody, ColorPalette, Notice, Popover, SelectControl, SlotFillProvider, TextControl, ToggleControl } from '@wordpress/components';
import { __, sprintf } from '@wordpress/i18n';
import { createQr, normalizeUrl } from './qr-code';
import { MIN_SIZE, MAX_SIZE, colorContrast, normalizeColor, normalizeSize, resolveColors } from './qr-settings';

const presetSizes = [300, 600, 1200];

function errorMessage(error) {
    if (error.code === 'invalidSize') { return __('Enter a whole number between 128 and 4096 pixels.', 'bk-qr'); }
    if (error.code === 'invalidUrl') { return __('Enter a valid HTTP or HTTPS URL.', 'bk-qr'); }
    if (error.code === 'tooLong') { return __('This URL is too long for a QR code. Use a shorter URL (maximum 2,953 encoded characters).', 'bk-qr'); }
    if (error.code === 'contrast') { return __('Foreground and background must be different colors.', 'bk-qr'); }
    if (error.code === 'invalidColor') { return __('Choose a valid foreground and background color.', 'bk-qr'); }
    return __('The QR code could not be generated. Reload the page and try again.', 'bk-qr');
}

function imageDimensions(width) {
    /* translators: %1$d: width and height of the square image in pixels. */
    return sprintf(__('PNG · %1$d × %1$d px', 'bk-qr'), width);
}

function Workspace({ config }) {
    const [url, setUrl] = useState(config.initialUrl);
    const [defaults, setDefaults] = useState(config.defaults);
    const [settings, setSettings] = useState(config.defaults);
    const [customSize, setCustomSize] = useState(!presetSizes.includes(config.defaults.size));
    const [solidBackground, setSolidBackground] = useState(config.defaults.background === 'transparent' ? '#ffffff' : config.defaults.background);
    const [surface, setSurface] = useState('checkerboard');
    const [image, setImage] = useState(null);
    const [generationError, setGenerationError] = useState(null);
    const [saving, setSaving] = useState(false);
    const [saveNotice, setSaveNotice] = useState(null);
    const { foreground, background, size } = settings;
    const exportSize = normalizeSize(size);
    const sizeError = exportSize === null ? errorMessage({ code: 'invalidSize' }) : null;
    const sourceMatches = config.context && url.trim() === config.context.url;
    /* translators: %s: post or page title. */
    const sourceTitle = sourceMatches ? sprintf(__('QR code for %s', 'bk-qr'), config.context.title) : null;
    const key = JSON.stringify([url, foreground, background, size]);
    const dirty = foreground !== defaults.foreground || background !== defaults.background || exportSize !== defaults.size;
    const colors = useMemo(() => {
        try { return { value: resolveColors(foreground, background) }; }
        catch (error) { return { error: errorMessage(error) }; }
    }, [foreground, background]);
    const contrast = colors.value ? colorContrast(colors.value) : null;
    const input = useMemo(() => {
        if (!url.trim()) { return {}; }
        try { return { value: normalizeUrl(url.trim()) }; }
        catch (error) { return { error: errorMessage(error) }; }
    }, [url]);

    useEffect(() => {
        if (!input.value || !colors.value || exportSize === null) { return; }
        const timer = setTimeout(() => {
            try {
                const qr = createQr(QRious, { value: input.value, size: exportSize, ...colors.value });
                setImage({ key, src: qr.toDataURL(), width: qr.size });
                setGenerationError(null);
            } catch (error) {
                setGenerationError({ key, message: errorMessage(error) });
            }
        }, 150);
        return () => clearTimeout(timer);
    }, [key, input, colors, exportSize]);

    const currentImage = image?.key === key ? image : null;
    const error = input.error || colors.error || sizeError || (generationError?.key === key ? generationError.message : null);
    function changeSetting(name, value) {
        if (saving) { return; }
        setSettings(current => ({ ...current, [name]: value }));
        setSaveNotice(null);
    }
    function changeColor(name, value) {
        const color = normalizeColor(value);
        if (!color || saving) { return; }
        if (name === 'background') { setSolidBackground(color); }
        changeSetting(name, color);
    }
    async function saveDefaults() {
        if (saving || colors.error || sizeError || !config.canSaveDefaults) { return; }
        setSaving(true);
        setSaveNotice(null);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);
        try {
            const response = await fetch(config.ajaxurl, {
                method: 'POST',
                credentials: 'same-origin',
                body: new URLSearchParams({ action: 'bk_qr_save_defaults', nonce: config.nonce, foreground, background, size }),
                signal: controller.signal
            });
            const payload = await response.json();
            if (!response.ok || !payload.success) {
                throw new Error(typeof payload.data === 'string' ? payload.data : __('The defaults could not be saved. Reload the page and try again.', 'bk-qr'));
            }
            setDefaults(payload.data);
            setSettings(payload.data);
            setSaveNotice({ status: 'success', text: __('Site defaults saved. New QR codes will use these settings.', 'bk-qr') });
        } catch (failure) {
            setSaveNotice({ status: 'error', text: failure.name === 'Error' ? failure.message : __('The defaults could not be saved. Reload the page and try again.', 'bk-qr') });
        } finally {
            clearTimeout(timer);
            setSaving(false);
        }
    }
    const palette = [
        { name: __('Black', 'bk-qr'), color: '#000000' },
        { name: __('White', 'bk-qr'), color: '#ffffff' },
        { name: __('Blue', 'bk-qr'), color: '#04316a' }
    ];

    return (
        <div className="bk-qr-layout">
            {config.context && <div className="bk-qr-source">
                {sourceTitle && <p>{sourceTitle}</p>}
                <a href={config.context.backUrl}>{config.context.backLabel}</a>
            </div>}
            <Card className="bk-qr-controls">
                <CardBody>
                    <h2>{__('Configure your QR code', 'bk-qr')}</h2>
                    <TextControl
                        label={__('Destination URL', 'bk-qr')}
                        type="url" value={url} onChange={setUrl}
                        placeholder="https://example.com/" autoComplete="off" spellCheck={false}
                        help={__('Enter an HTTP or HTTPS URL. The preview updates automatically.', 'bk-qr')}
                    />
                    <div className="bk-qr-url-actions">
                        <Button variant="secondary" href={input.value || undefined} disabled={!input.value}
                            target="_blank" rel="noopener noreferrer"
                            aria-label={__('Test URL (opens in a new tab)', 'bk-qr')}>
                            {__('Test URL', 'bk-qr')}
                        </Button>
                    </div>
                    <div className="bk-qr-color-fields">
                        <fieldset className="bk-qr-color-field" disabled={saving}>
                            <legend>{__('Foreground', 'bk-qr')}</legend>
                            <ColorPalette aria-label={__('Foreground', 'bk-qr')} colors={palette} value={foreground} clearable={false} disableCustomColors={false} enableAlpha={false} onChange={value => changeColor('foreground', value)} />
                        </fieldset>
                        <fieldset className="bk-qr-color-field" disabled={saving}>
                            <legend>{__('Background', 'bk-qr')}</legend>
                            {background !== 'transparent' && <ColorPalette aria-label={__('Background', 'bk-qr')} colors={palette} value={background} clearable={false} disableCustomColors={false} enableAlpha={false} onChange={value => changeColor('background', value)} />}
                            <ToggleControl label={__('Transparent background', 'bk-qr')} checked={background === 'transparent'} disabled={saving} onChange={transparent => {
                                if (saving) { return; }
                                if (transparent) { setSolidBackground(background); }
                                changeSetting('background', transparent ? 'transparent' : solidBackground);
                            }} />
                        </fieldset>
                    </div>
                    <SelectControl
                        label={__('Export size', 'bk-qr')} value={customSize ? 'custom' : String(size)} disabled={saving}
                        options={[
                            { label: __('Small — approximately 300 px', 'bk-qr'), value: '300' },
                            { label: __('Medium — approximately 600 px', 'bk-qr'), value: '600' },
                            { label: __('Large — approximately 1200 px', 'bk-qr'), value: '1200' },
                            { label: __('Custom size', 'bk-qr'), value: 'custom' }
                        ]}
                        onChange={value => {
                            if (saving) { return; }
                            setCustomSize(value === 'custom');
                            if (value !== 'custom') { changeSetting('size', Number(value)); }
                        }}
                        help={__('Dense QR codes may need a larger image to remain readable. The preview shows the final dimensions.', 'bk-qr')}
                    />
                    {customSize && <TextControl
                        label={__('Side length in pixels', 'bk-qr')}
                        type="number" min={MIN_SIZE} max={MAX_SIZE} step={1}
                        value={String(size)} disabled={saving} aria-invalid={Boolean(sizeError)}
                        onChange={value => changeSetting('size', value)}
                        help={__('Width and height are identical. Enter a whole number from 128 to 4096.', 'bk-qr')}
                    />}
                    <div className="bk-qr-defaults">
                        <p>{__('These controls change your current download. Site defaults are saved separately.', 'bk-qr')}</p>
                        <div className="bk-qr-actions">
                            <Button variant="secondary" disabled={!dirty || saving} onClick={() => { setSettings(defaults); setCustomSize(!presetSizes.includes(defaults.size)); setSolidBackground(defaults.background === 'transparent' ? '#ffffff' : defaults.background); setSaveNotice(null); }}>{__('Reset to defaults', 'bk-qr')}</Button>
                            {config.canSaveDefaults && <Button variant="secondary" disabled={!dirty || Boolean(colors.error || sizeError) || saving} isBusy={saving} onClick={saveDefaults}>{saving ? __('Saving…', 'bk-qr') : __('Save as defaults', 'bk-qr')}</Button>}
                        </div>
                        {saveNotice && <Notice status={saveNotice.status} isDismissible={false}>{saveNotice.text}</Notice>}
                    </div>
                </CardBody>
            </Card>
            <Card className="bk-qr-preview">
                <CardBody>
                    <h2>{__('Preview and download', 'bk-qr')}</h2>
                    {error && <Notice status="error" isDismissible={false}>{error}</Notice>}
                    <div className={'bk-qr-preview-surface bk-qr-surface-' + surface} aria-busy={Boolean(input.value && !error && !currentImage)}>
                        {currentImage && !error
                            ? <img src={currentImage.src} width={currentImage.width} height={currentImage.width} alt={__('Generated QR code', 'bk-qr')} />
                            : <p className="bk-qr-placeholder">{error ? __('Update the settings to generate a QR code.', 'bk-qr') : input.value ? __('Generating QR code…', 'bk-qr') : __('Enter a URL to see your QR code.', 'bk-qr')}</p>}
                    </div>
                    {background === 'transparent' && <SelectControl
                        label={__('Preview background', 'bk-qr')} value={surface}
                        options={[{ label: __('Checkerboard', 'bk-qr'), value: 'checkerboard' }, { label: __('White', 'bk-qr'), value: 'white' }, { label: __('Black', 'bk-qr'), value: 'black' }]}
                        onChange={setSurface} help={__('This background is only for the preview; the downloaded PNG stays transparent.', 'bk-qr')}
                    />}
                    {contrast && contrast.ratio < 3 && <Notice status="warning" isDismissible={false}>{__('These colors have low contrast. Use more contrasting colors and test the code before publishing.', 'bk-qr')}</Notice>}
                    {(background === 'transparent' || contrast?.inverted) && <Notice status="warning" isDismissible={false}>{__('Test this code on its intended background. Transparent or inverted codes may not work with every scanner.', 'bk-qr')}</Notice>}
                    <p className="bk-qr-dimensions" role="status" aria-live="polite">{currentImage && !error
                        ? imageDimensions(currentImage.width) : '\u00a0'}</p>
                    {currentImage && !error
                        ? <Button variant="primary" href={currentImage.src} download={sourceMatches ? config.context.filename : 'qr-code.png'}>{__('Download PNG', 'bk-qr')}</Button>
                        : <Button variant="primary" disabled>{__('Download PNG', 'bk-qr')}</Button>}
                </CardBody>
            </Card>
        </div>
    );
}

const container = document.getElementById('bk-qr-app');
if (container) {
    createRoot(container).render(<SlotFillProvider><Workspace config={bkQrAdmin} /><Popover.Slot /></SlotFillProvider>);
}
