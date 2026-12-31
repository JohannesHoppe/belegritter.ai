import{An as Ws,At as Hs,Br as pr,Ci as yM,Cn as VD,Di as zY,Fn as Ye$1,Fr as oo,Gn as cN,Ht as Ku,Ir as or,Jr as ro,Kn as ce,Nr as oe,Nt as In,On as WD,Pn as Y_,Pr as on,R as te,Rn as Z_,Rr as pe,Sn as V7,Tn as Vu,Ur as q,Ut as Lb,V,Vn as _h,Vr as pt,Wn as bt,Wr as qe$1,Xr as to,Yr as rr,Yt as NM,_n as St,ai as uw,ar as fr,bn as Tt,bt as Dl,cn as Q_,cr as go,dn as Rc,dr as he,ei as uO,fn as Rm,ft as Ac,gr as ir,i as B,ir as fi,jn as X,ki as l,kr as no,li as vM,ln as R,mi as wh,mn as SS,mt as B7,ni as ui,nr as f,oi as v,q as le$1,qt as Ml,ri as us,rn as Ot,tn as On,ur as hO,vi as xl,vt as Ct,wr as le,xr as kn,y as A,yi as xn,zr as pi}from"./main-PYG4BSQB.js";import{t as Z}from"./chunk-CTyNdadb.js";import{n as U}from"./chunk-DnSnA4U_.js";import{i as we,n as hi,t as De}from"./chunk-CmljfXxA.js";import"./chunk-BKsMDi-t.js";import{t as v$1}from"./chunk-B_je9qwJ.js";import{f as at$1}from"./chunk-DzK8s2-R.js";var Le=(()=>{class t{labelPosition=`after`;static ɵfac=function(a){return new(a||t)};static ɵcmp=(function(){return pe({type:t,selectors:[[``,`mat-internal-form-field`,``]],hostAttrs:[1,`mdc-form-field`,`mat-internal-form-field`],hostVars:2,hostBindings:function(l,s){l&2&&Ye$1(`mdc-form-field--align-end`,s.labelPosition===`before`)},inputs:{labelPosition:`labelPosition`},ngContentSelectors:[`*`],decls:1,vars:0,template:function(l,s){l&1&&(ir(),Ct(0))},styles:[`.mat-internal-form-field {
  -moz-osx-font-smoothing: grayscale;
  -webkit-font-smoothing: antialiased;
  display: inline-flex;
  align-items: center;
  vertical-align: middle;
}
.mat-internal-form-field > label, .mat-internal-form-field > .mat-internal-form-field-label {
  margin-left: 0;
  margin-right: auto;
  padding-left: 4px;
  padding-right: 0;
  order: 0;
}
[dir=rtl] .mat-internal-form-field > label, [dir=rtl] .mat-internal-form-field > .mat-internal-form-field-label {
  margin-left: auto;
  margin-right: 0;
  padding-left: 0;
  padding-right: 4px;
}

.mdc-form-field--align-end > label, .mdc-form-field--align-end > .mat-internal-form-field-label {
  margin-left: auto;
  margin-right: 0;
  padding-left: 0;
  padding-right: 4px;
  order: -1;
}
[dir=rtl] .mdc-form-field--align-end .mdc-form-field--align-end label, [dir=rtl] .mdc-form-field--align-end .mdc-form-field--align-end .mat-internal-form-field-label {
  margin-left: 0;
  margin-right: auto;
  padding-left: 4px;
  padding-right: 0;
}
`],encapsulation:2})})()}return t})();var qe=new v(`mat-slide-toggle-default-options`,{providedIn:`root`,factory:()=>({disableToggleValue:!1,hideIcon:!1,disabledInteractive:!1})});var E=class{source;checked;constructor(n,e){this.source=n,this.checked=e}};var F=(()=>{class t{_elementRef=f(q);_focusMonitor=f(Rm);_changeDetectorRef=f(on);defaults=f(qe);_onChange=e=>{};_onTouched=()=>{};_validatorOnChange=()=>{};_uniqueId;_checked=!1;_createChangeEvent(e){return new E(this,e)}_labelId;get buttonId(){return`${this.id||this._uniqueId}-button`}_switchElement;focus(){this._switchElement.nativeElement.focus()}_noopAnimations=On();_focused=!1;name=null;id;labelPosition=`after`;ariaLabel=null;ariaLabelledby=null;ariaDescribedby;required=!1;color;disabled=!1;fullWidth=!1;disableRipple=!1;tabIndex=0;get checked(){return this._checked}set checked(e){this._checked=e,this._changeDetectorRef.markForCheck()}hideIcon;disabledInteractive;change=new X;toggleChange=new X;get inputId(){return`${this.id||this._uniqueId}-input`}constructor(){f(Tt).load(VD);let e=f(new pi(`tabindex`),{optional:!0}),a=this.defaults;this.tabIndex=e==null?0:parseInt(e)||0,this.color=a.color||`accent`,this.id=this._uniqueId=f(go).getId(`mat-mdc-slide-toggle-`),this.hideIcon=a.hideIcon??!1,this.disabledInteractive=a.disabledInteractive??!1,this._labelId=this._uniqueId+`-label`}ngAfterContentInit(){this._focusMonitor.monitor(this._elementRef,!0).subscribe(e=>{e===`keyboard`||e===`program`?(this._focused=!0,this._changeDetectorRef.markForCheck()):e||Promise.resolve().then(()=>{this._focused=!1,this._onTouched(),this._changeDetectorRef.markForCheck()})})}ngOnChanges(e){e.required&&this._validatorOnChange()}ngOnDestroy(){this._focusMonitor.stopMonitoring(this._elementRef)}writeValue(e){this.checked=!!e}registerOnChange(e){this._onChange=e}registerOnTouched(e){this._onTouched=e}validate(e){return this.required&&e.value!==!0?{required:!0}:null}registerOnValidatorChange(e){this._validatorOnChange=e}setDisabledState(e){this.disabled=e,this._changeDetectorRef.markForCheck()}toggle(){this.checked=!this.checked,this._onChange(this.checked)}_emitChangeEvent(){this._onChange(this.checked),this.change.emit(this._createChangeEvent(this.checked))}_handleClick(){this.disabled||(this.toggleChange.emit(),this.defaults.disableToggleValue||(this.checked=!this.checked,this._onChange(this.checked),this.change.emit(new E(this,this.checked))))}_getAriaLabelledBy(){return this.ariaLabelledby?this.ariaLabelledby:this.ariaLabel?null:this._labelId}static ɵfac=function(a){return new(a||t)};static ɵcmp=(function(){let e=[`switch`],a=[`*`];function l(s,b){s&1&&(rr(0,`span`,11),Lb(),rr(1,`svg`,13),ui(2,`path`,14),or(),rr(3,`svg`,15),ui(4,`path`,16),or()())}return pe({type:t,selectors:[[`mat-slide-toggle`]],viewQuery:function(b,i){if(b&1&&Hs(e,5),b&2){let N;no(N=ro())&&(i._switchElement=N.first)}},hostAttrs:[1,`mat-mdc-slide-toggle`],hostVars:15,hostBindings:function(b,i){b&2&&(Q_(`id`,i.id),pt(`tabindex`,null)(`aria-label`,null)(`name`,null)(`aria-labelledby`,null),oo(i.color?`mat-`+i.color:``),Ye$1(`mat-mdc-slide-toggle-focused`,i._focused)(`mat-mdc-slide-toggle-checked`,i.checked)(`mat-slide-toggle-full-width`,i.fullWidth)(`_mat-animation-noopable`,i._noopAnimations))},inputs:{name:`name`,id:`id`,labelPosition:`labelPosition`,ariaLabel:[0,`aria-label`,`ariaLabel`],ariaLabelledby:[0,`aria-labelledby`,`ariaLabelledby`],ariaDescribedby:[0,`aria-describedby`,`ariaDescribedby`],required:[2,`required`,`required`,le],color:`color`,disabled:[2,`disabled`,`disabled`,le],fullWidth:[2,`fullWidth`,`fullWidth`,le],disableRipple:[2,`disableRipple`,`disableRipple`,le],tabIndex:[2,`tabIndex`,`tabIndex`,s=>s==null?0:Ws(s)],checked:[2,`checked`,`checked`,le],hideIcon:[2,`hideIcon`,`hideIcon`,le],disabledInteractive:[2,`disabledInteractive`,`disabledInteractive`,le]},outputs:{change:`change`,toggleChange:`toggleChange`},exportAs:[`matSlideToggle`],features:[wh([{provide:te,useExisting:us(()=>t),multi:!0},{provide:A,useExisting:t,multi:!0}]),St],ngContentSelectors:a,decls:14,vars:27,consts:[[`switch`,``],[`mat-internal-form-field`,``,3,`labelPosition`],[`role`,`switch`,`type`,`button`,1,`mdc-switch`,3,`click`,`tabIndex`,`disabled`],[1,`mat-mdc-slide-toggle-touch-target`],[1,`mdc-switch__track`],[1,`mdc-switch__handle-track`],[1,`mdc-switch__handle`],[1,`mdc-switch__shadow`],[1,`mdc-elevation-overlay`],[1,`mdc-switch__ripple`],[`mat-ripple`,``,1,`mat-mdc-slide-toggle-ripple`,`mat-focus-indicator`,3,`matRippleTrigger`,`matRippleDisabled`,`matRippleCentered`],[1,`mdc-switch__icons`],[1,`mdc-label`,3,`click`,`for`],[`viewBox`,`0 0 24 24`,`aria-hidden`,`true`,1,`mdc-switch__icon`,`mdc-switch__icon--on`],[`d`,`M19.69,5.23L8.96,15.96l-4.23-4.23L2.96,13.5l6,6L21.46,7L19.69,5.23z`],[`viewBox`,`0 0 24 24`,`aria-hidden`,`true`,1,`mdc-switch__icon`,`mdc-switch__icon--off`],[`d`,`M20 13H4v-2h16v2z`]],template:function(b,i){if(b&1&&(ir(),rr(0,`div`,1)(1,`button`,2,0),to(`click`,function(){return i._handleClick()}),ui(3,`div`,3)(4,`span`,4),rr(5,`span`,5)(6,`span`,6)(7,`span`,7),ui(8,`span`,8),or(),rr(9,`span`,9),ui(10,`span`,10),or(),In(11,l,5,0,`span`,11),or()()(),rr(12,`label`,12),to(`click`,function(Oe){return Oe.stopPropagation()}),Ct(13),or()()),b&2){let N=NM(2);Z_(`labelPosition`,i.labelPosition),qe$1(),Ye$1(`mdc-switch--selected`,i.checked)(`mdc-switch--unselected`,!i.checked)(`mdc-switch--checked`,i.checked)(`mdc-switch--disabled`,i.disabled)(`mat-mdc-slide-toggle-disabled-interactive`,i.disabledInteractive),Z_(`tabIndex`,i.disabled&&!i.disabledInteractive?-1:i.tabIndex)(`disabled`,i.disabled&&!i.disabledInteractive),pt(`id`,i.buttonId)(`name`,i.name)(`aria-label`,i.ariaLabel)(`aria-labelledby`,i._getAriaLabelledBy())(`aria-describedby`,i.ariaDescribedby)(`aria-required`,i.required||null)(`aria-checked`,i.checked)(`aria-disabled`,i.disabled&&i.disabledInteractive?`true`:null),qe$1(9),Z_(`matRippleTrigger`,N)(`matRippleDisabled`,i.disableRipple||i.disabled)(`matRippleCentered`,!0),qe$1(),xn(i.hideIcon?-1:11),qe$1(),Z_(`for`,i.buttonId),pt(`id`,i._labelId)}},dependencies:[zY,Le],styles:[`.mdc-switch {
  align-items: center;
  background: none;
  border: none;
  cursor: pointer;
  display: inline-flex;
  flex-shrink: 0;
  margin: 0;
  outline: none;
  overflow: visible;
  padding: 0;
  position: relative;
  width: var(--%NS%mat-slide-toggle-track-width, 52px);
}
.mdc-switch.mdc-switch--disabled {
  cursor: default;
  pointer-events: none;
}
.mdc-switch.mat-mdc-slide-toggle-disabled-interactive {
  pointer-events: auto;
}

.mdc-switch__track {
  overflow: hidden;
  position: relative;
  width: 100%;
  height: var(--%NS%mat-slide-toggle-track-height, 32px);
  border-radius: var(--%NS%mat-slide-toggle-track-shape, var(--%NS%mat-sys-corner-full));
}
.mdc-switch--disabled.mdc-switch .mdc-switch__track {
  opacity: var(--%NS%mat-slide-toggle-disabled-track-opacity, 0.12);
}
.mdc-switch__track::before, .mdc-switch__track::after {
  border: 1px solid transparent;
  border-radius: inherit;
  box-sizing: border-box;
  content: "";
  height: 100%;
  left: 0;
  position: absolute;
  width: 100%;
  border-width: var(--%NS%mat-slide-toggle-track-outline-width, 2px);
  border-color: var(--%NS%mat-slide-toggle-track-outline-color, var(--%NS%mat-sys-outline));
}
.mdc-switch--selected .mdc-switch__track::before, .mdc-switch--selected .mdc-switch__track::after {
  border-width: var(--%NS%mat-slide-toggle-selected-track-outline-width, 2px);
  border-color: var(--%NS%mat-slide-toggle-selected-track-outline-color, transparent);
}
.mdc-switch--disabled .mdc-switch__track::before, .mdc-switch--disabled .mdc-switch__track::after {
  border-width: var(--%NS%mat-slide-toggle-disabled-unselected-track-outline-width, 2px);
  border-color: var(--%NS%mat-slide-toggle-disabled-unselected-track-outline-color, var(--%NS%mat-sys-on-surface));
}
@media (forced-colors: active) {
  .mdc-switch__track {
    border-color: currentColor;
  }
}
.mdc-switch__track::before {
  transition: transform 75ms 0ms cubic-bezier(0, 0, 0.2, 1);
  transform: translateX(0);
  background: var(--%NS%mat-slide-toggle-unselected-track-color, var(--%NS%mat-sys-surface-variant));
}
.mdc-switch--selected .mdc-switch__track::before {
  transition: transform 75ms 0ms cubic-bezier(0.4, 0, 0.6, 1);
  transform: translateX(100%);
}
[dir=rtl] .mdc-switch--selected .mdc-switch--selected .mdc-switch__track::before {
  transform: translateX(-100%);
}
.mdc-switch--selected .mdc-switch__track::before {
  opacity: var(--%NS%mat-slide-toggle-hidden-track-opacity, 0);
  transition: var(--%NS%mat-slide-toggle-hidden-track-transition, opacity 75ms);
}
.mdc-switch--unselected .mdc-switch__track::before {
  opacity: var(--%NS%mat-slide-toggle-visible-track-opacity, 1);
  transition: var(--%NS%mat-slide-toggle-visible-track-transition, opacity 75ms);
}
.mdc-switch:enabled:hover:not(:focus):not(:active) .mdc-switch__track::before {
  background: var(--%NS%mat-slide-toggle-unselected-hover-track-color, var(--%NS%mat-sys-surface-variant));
}
.mdc-switch:enabled:focus:not(:active) .mdc-switch__track::before {
  background: var(--%NS%mat-slide-toggle-unselected-focus-track-color, var(--%NS%mat-sys-surface-variant));
}
.mdc-switch:enabled:active .mdc-switch__track::before {
  background: var(--%NS%mat-slide-toggle-unselected-pressed-track-color, var(--%NS%mat-sys-surface-variant));
}
.mat-mdc-slide-toggle-disabled-interactive.mdc-switch--%NS%disabled:hover:not(:focus):not(:active) .mdc-switch__track::before, .mat-mdc-slide-toggle-disabled-interactive.mdc-switch--%NS%disabled:focus:not(:active) .mdc-switch__track::before, .mat-mdc-slide-toggle-disabled-interactive.mdc-switch--%NS%disabled:active .mdc-switch__track::before, .mdc-switch.mdc-switch--disabled .mdc-switch__track::before {
  background: var(--%NS%mat-slide-toggle-disabled-unselected-track-color, var(--%NS%mat-sys-surface-variant));
}
.mdc-switch__track::after {
  transform: translateX(-100%);
  background: var(--%NS%mat-slide-toggle-selected-track-color, var(--%NS%mat-sys-primary));
}
[dir=rtl] .mdc-switch__track::after {
  transform: translateX(100%);
}
.mdc-switch--selected .mdc-switch__track::after {
  transform: translateX(0);
}
.mdc-switch--selected .mdc-switch__track::after {
  opacity: var(--%NS%mat-slide-toggle-visible-track-opacity, 1);
  transition: var(--%NS%mat-slide-toggle-visible-track-transition, opacity 75ms);
}
.mdc-switch--unselected .mdc-switch__track::after {
  opacity: var(--%NS%mat-slide-toggle-hidden-track-opacity, 0);
  transition: var(--%NS%mat-slide-toggle-hidden-track-transition, opacity 75ms);
}
.mdc-switch:enabled:hover:not(:focus):not(:active) .mdc-switch__track::after {
  background: var(--%NS%mat-slide-toggle-selected-hover-track-color, var(--%NS%mat-sys-primary));
}
.mdc-switch:enabled:focus:not(:active) .mdc-switch__track::after {
  background: var(--%NS%mat-slide-toggle-selected-focus-track-color, var(--%NS%mat-sys-primary));
}
.mdc-switch:enabled:active .mdc-switch__track::after {
  background: var(--%NS%mat-slide-toggle-selected-pressed-track-color, var(--%NS%mat-sys-primary));
}
.mat-mdc-slide-toggle-disabled-interactive.mdc-switch--%NS%disabled:hover:not(:focus):not(:active) .mdc-switch__track::after, .mat-mdc-slide-toggle-disabled-interactive.mdc-switch--%NS%disabled:focus:not(:active) .mdc-switch__track::after, .mat-mdc-slide-toggle-disabled-interactive.mdc-switch--%NS%disabled:active .mdc-switch__track::after, .mdc-switch.mdc-switch--disabled .mdc-switch__track::after {
  background: var(--%NS%mat-slide-toggle-disabled-selected-track-color, var(--%NS%mat-sys-on-surface));
}

.mdc-switch__handle-track {
  height: 100%;
  pointer-events: none;
  position: absolute;
  top: 0;
  transition: transform 75ms 0ms cubic-bezier(0.4, 0, 0.2, 1);
  left: 0;
  right: auto;
  transform: translateX(0);
  width: calc(100% - var(--%NS%mat-slide-toggle-handle-width));
}
[dir=rtl] .mdc-switch__handle-track {
  left: auto;
  right: 0;
}
.mdc-switch--selected .mdc-switch__handle-track {
  transform: translateX(100%);
}
[dir=rtl] .mdc-switch--selected .mdc-switch__handle-track {
  transform: translateX(-100%);
}

.mdc-switch__handle {
  display: flex;
  pointer-events: auto;
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  left: 0;
  right: auto;
  transition: width 75ms cubic-bezier(0.4, 0, 0.2, 1), height 75ms cubic-bezier(0.4, 0, 0.2, 1), margin 75ms cubic-bezier(0.4, 0, 0.2, 1);
  width: var(--%NS%mat-slide-toggle-handle-width);
  height: var(--%NS%mat-slide-toggle-handle-height);
  border-radius: var(--%NS%mat-slide-toggle-handle-shape, var(--%NS%mat-sys-corner-full));
}
[dir=rtl] .mdc-switch__handle {
  left: auto;
  right: 0;
}
.mat-mdc-slide-toggle .mdc-switch--unselected .mdc-switch__handle {
  width: var(--%NS%mat-slide-toggle-unselected-handle-size, 16px);
  height: var(--%NS%mat-slide-toggle-unselected-handle-size, 16px);
  margin: var(--%NS%mat-slide-toggle-unselected-handle-horizontal-margin, 0 8px);
}
.mat-mdc-slide-toggle .mdc-switch--unselected .mdc-switch__handle:has(.mdc-switch__icons) {
  margin: var(--%NS%mat-slide-toggle-unselected-with-icon-handle-horizontal-margin, 0 4px);
}
.mat-mdc-slide-toggle .mdc-switch--selected .mdc-switch__handle {
  width: var(--%NS%mat-slide-toggle-selected-handle-size, 24px);
  height: var(--%NS%mat-slide-toggle-selected-handle-size, 24px);
  margin: var(--%NS%mat-slide-toggle-selected-handle-horizontal-margin, 0 24px);
}
.mat-mdc-slide-toggle .mdc-switch--selected .mdc-switch__handle:has(.mdc-switch__icons) {
  margin: var(--%NS%mat-slide-toggle-selected-with-icon-handle-horizontal-margin, 0 24px);
}
.mat-mdc-slide-toggle .mdc-switch__handle:has(.mdc-switch__icons) {
  width: var(--%NS%mat-slide-toggle-with-icon-handle-size, 24px);
  height: var(--%NS%mat-slide-toggle-with-icon-handle-size, 24px);
}
.mat-mdc-slide-toggle .mdc-switch:active:not(.mdc-switch--disabled) .mdc-switch__handle {
  width: var(--%NS%mat-slide-toggle-pressed-handle-size, 28px);
  height: var(--%NS%mat-slide-toggle-pressed-handle-size, 28px);
}
.mat-mdc-slide-toggle .mdc-switch--%NS%selected:active:not(.mdc-switch--disabled) .mdc-switch__handle {
  margin: var(--%NS%mat-slide-toggle-selected-pressed-handle-horizontal-margin, 0 22px);
}
.mat-mdc-slide-toggle .mdc-switch--%NS%unselected:active:not(.mdc-switch--disabled) .mdc-switch__handle {
  margin: var(--%NS%mat-slide-toggle-unselected-pressed-handle-horizontal-margin, 0 2px);
}
.mdc-switch--disabled.mdc-switch--selected .mdc-switch__handle::after {
  opacity: var(--%NS%mat-slide-toggle-disabled-selected-handle-opacity, 1);
}
.mdc-switch--disabled.mdc-switch--unselected .mdc-switch__handle::after {
  opacity: var(--%NS%mat-slide-toggle-disabled-unselected-handle-opacity, 0.38);
}
.mdc-switch__handle::before, .mdc-switch__handle::after {
  border: 1px solid transparent;
  border-radius: inherit;
  box-sizing: border-box;
  content: "";
  width: 100%;
  height: 100%;
  left: 0;
  position: absolute;
  top: 0;
  transition: background-color 75ms 0ms cubic-bezier(0.4, 0, 0.2, 1), border-color 75ms 0ms cubic-bezier(0.4, 0, 0.2, 1);
  z-index: -1;
}
@media (forced-colors: active) {
  .mdc-switch__handle::before, .mdc-switch__handle::after {
    border-color: currentColor;
  }
}
.mdc-switch--%NS%selected:enabled .mdc-switch__handle::after {
  background: var(--%NS%mat-slide-toggle-selected-handle-color, var(--%NS%mat-sys-on-primary));
}
.mdc-switch--%NS%selected:enabled:hover:not(:focus):not(:active) .mdc-switch__handle::after {
  background: var(--%NS%mat-slide-toggle-selected-hover-handle-color, var(--%NS%mat-sys-primary-container));
}
.mdc-switch--%NS%selected:enabled:focus:not(:active) .mdc-switch__handle::after {
  background: var(--%NS%mat-slide-toggle-selected-focus-handle-color, var(--%NS%mat-sys-primary-container));
}
.mdc-switch--%NS%selected:enabled:active .mdc-switch__handle::after {
  background: var(--%NS%mat-slide-toggle-selected-pressed-handle-color, var(--%NS%mat-sys-primary-container));
}
.mat-mdc-slide-toggle-disabled-interactive.mdc-switch--disabled.mdc-switch--%NS%selected:hover:not(:focus):not(:active) .mdc-switch__handle::after, .mat-mdc-slide-toggle-disabled-interactive.mdc-switch--disabled.mdc-switch--%NS%selected:focus:not(:active) .mdc-switch__handle::after, .mat-mdc-slide-toggle-disabled-interactive.mdc-switch--disabled.mdc-switch--%NS%selected:active .mdc-switch__handle::after, .mdc-switch--selected.mdc-switch--disabled .mdc-switch__handle::after {
  background: var(--%NS%mat-slide-toggle-disabled-selected-handle-color, var(--%NS%mat-sys-surface));
}
.mdc-switch--%NS%unselected:enabled .mdc-switch__handle::after {
  background: var(--%NS%mat-slide-toggle-unselected-handle-color, var(--%NS%mat-sys-outline));
}
.mdc-switch--%NS%unselected:enabled:hover:not(:focus):not(:active) .mdc-switch__handle::after {
  background: var(--%NS%mat-slide-toggle-unselected-hover-handle-color, var(--%NS%mat-sys-on-surface-variant));
}
.mdc-switch--%NS%unselected:enabled:focus:not(:active) .mdc-switch__handle::after {
  background: var(--%NS%mat-slide-toggle-unselected-focus-handle-color, var(--%NS%mat-sys-on-surface-variant));
}
.mdc-switch--%NS%unselected:enabled:active .mdc-switch__handle::after {
  background: var(--%NS%mat-slide-toggle-unselected-pressed-handle-color, var(--%NS%mat-sys-on-surface-variant));
}
.mdc-switch--unselected.mdc-switch--disabled .mdc-switch__handle::after {
  background: var(--%NS%mat-slide-toggle-disabled-unselected-handle-color, var(--%NS%mat-sys-on-surface));
}
.mdc-switch__handle::before {
  background: var(--%NS%mat-slide-toggle-handle-surface-color);
}

.mdc-switch__shadow {
  border-radius: inherit;
  bottom: 0;
  left: 0;
  position: absolute;
  right: 0;
  top: 0;
}
.mdc-switch:enabled .mdc-switch__shadow {
  box-shadow: var(--%NS%mat-slide-toggle-handle-elevation-shadow);
}
.mat-mdc-slide-toggle-disabled-interactive.mdc-switch--%NS%disabled:hover:not(:focus):not(:active) .mdc-switch__shadow, .mat-mdc-slide-toggle-disabled-interactive.mdc-switch--%NS%disabled:focus:not(:active) .mdc-switch__shadow, .mat-mdc-slide-toggle-disabled-interactive.mdc-switch--%NS%disabled:active .mdc-switch__shadow, .mdc-switch.mdc-switch--disabled .mdc-switch__shadow {
  box-shadow: var(--%NS%mat-slide-toggle-disabled-handle-elevation-shadow);
}

.mdc-switch__ripple {
  left: 50%;
  position: absolute;
  top: 50%;
  transform: translate(-50%, -50%);
  z-index: -1;
  width: var(--%NS%mat-slide-toggle-state-layer-size, 40px);
  height: var(--%NS%mat-slide-toggle-state-layer-size, 40px);
}
.mdc-switch__ripple::after {
  content: "";
  opacity: 0;
}
.mdc-switch--disabled .mdc-switch__ripple::after {
  display: none;
}
.mat-mdc-slide-toggle-disabled-interactive .mdc-switch__ripple::after {
  display: block;
}
.mdc-switch:hover .mdc-switch__ripple::after {
  transition: 75ms opacity cubic-bezier(0, 0, 0.2, 1);
}
.mat-mdc-slide-toggle-disabled-interactive.mdc-switch--%NS%disabled:enabled:focus .mdc-switch__ripple::after, .mat-mdc-slide-toggle-disabled-interactive.mdc-switch--%NS%disabled:enabled:active .mdc-switch__ripple::after, .mat-mdc-slide-toggle-disabled-interactive.mdc-switch--%NS%disabled:enabled:hover:not(:focus) .mdc-switch__ripple::after, .mdc-switch--%NS%unselected:enabled:hover:not(:focus) .mdc-switch__ripple::after {
  background: var(--%NS%mat-slide-toggle-unselected-hover-state-layer-color, var(--%NS%mat-sys-on-surface));
  opacity: var(--%NS%mat-slide-toggle-unselected-hover-state-layer-opacity, var(--%NS%mat-sys-hover-state-layer-opacity));
}
.mdc-switch--%NS%unselected:enabled:focus .mdc-switch__ripple::after {
  background: var(--%NS%mat-slide-toggle-unselected-focus-state-layer-color, var(--%NS%mat-sys-on-surface));
  opacity: var(--%NS%mat-slide-toggle-unselected-focus-state-layer-opacity, var(--%NS%mat-sys-focus-state-layer-opacity));
}
.mdc-switch--%NS%unselected:enabled:active .mdc-switch__ripple::after {
  background: var(--%NS%mat-slide-toggle-unselected-pressed-state-layer-color, var(--%NS%mat-sys-on-surface));
  opacity: var(--%NS%mat-slide-toggle-unselected-pressed-state-layer-opacity, var(--%NS%mat-sys-pressed-state-layer-opacity));
  transition: opacity 75ms linear;
}
.mdc-switch--%NS%selected:enabled:hover:not(:focus) .mdc-switch__ripple::after {
  background: var(--%NS%mat-slide-toggle-selected-hover-state-layer-color, var(--%NS%mat-sys-primary));
  opacity: var(--%NS%mat-slide-toggle-selected-hover-state-layer-opacity, var(--%NS%mat-sys-hover-state-layer-opacity));
}
.mdc-switch--%NS%selected:enabled:focus .mdc-switch__ripple::after {
  background: var(--%NS%mat-slide-toggle-selected-focus-state-layer-color, var(--%NS%mat-sys-primary));
  opacity: var(--%NS%mat-slide-toggle-selected-focus-state-layer-opacity, var(--%NS%mat-sys-focus-state-layer-opacity));
}
.mdc-switch--%NS%selected:enabled:active .mdc-switch__ripple::after {
  background: var(--%NS%mat-slide-toggle-selected-pressed-state-layer-color, var(--%NS%mat-sys-primary));
  opacity: var(--%NS%mat-slide-toggle-selected-pressed-state-layer-opacity, var(--%NS%mat-sys-pressed-state-layer-opacity));
  transition: opacity 75ms linear;
}

.mdc-switch__icons {
  position: relative;
  height: 100%;
  width: 100%;
  z-index: 1;
  transform: translateZ(0);
}
.mdc-switch--disabled.mdc-switch--unselected .mdc-switch__icons {
  opacity: var(--%NS%mat-slide-toggle-disabled-unselected-icon-opacity, 0.38);
}
.mdc-switch--disabled.mdc-switch--selected .mdc-switch__icons {
  opacity: var(--%NS%mat-slide-toggle-disabled-selected-icon-opacity, 0.38);
}

.mdc-switch__icon {
  bottom: 0;
  left: 0;
  margin: auto;
  position: absolute;
  right: 0;
  top: 0;
  opacity: 0;
  transition: opacity 30ms 0ms cubic-bezier(0.4, 0, 1, 1);
}
.mdc-switch--unselected .mdc-switch__icon {
  width: var(--%NS%mat-slide-toggle-unselected-icon-size, 16px);
  height: var(--%NS%mat-slide-toggle-unselected-icon-size, 16px);
  fill: var(--%NS%mat-slide-toggle-unselected-icon-color, var(--%NS%mat-sys-surface-variant));
}
.mdc-switch--unselected.mdc-switch--disabled .mdc-switch__icon {
  fill: var(--%NS%mat-slide-toggle-disabled-unselected-icon-color, var(--%NS%mat-sys-surface-variant));
}
.mdc-switch--selected .mdc-switch__icon {
  width: var(--%NS%mat-slide-toggle-selected-icon-size, 16px);
  height: var(--%NS%mat-slide-toggle-selected-icon-size, 16px);
  fill: var(--%NS%mat-slide-toggle-selected-icon-color, var(--%NS%mat-sys-on-primary-container));
}
.mdc-switch--selected.mdc-switch--disabled .mdc-switch__icon {
  fill: var(--%NS%mat-slide-toggle-disabled-selected-icon-color, var(--%NS%mat-sys-on-surface));
}

.mdc-switch--selected .mdc-switch__icon--on,
.mdc-switch--unselected .mdc-switch__icon--off {
  opacity: 1;
  transition: opacity 45ms 30ms cubic-bezier(0, 0, 0.2, 1);
}

.mat-mdc-slide-toggle {
  -webkit-user-select: none;
  user-select: none;
  display: inline-block;
  -webkit-tap-highlight-color: transparent;
  outline: 0;
}
.mat-mdc-slide-toggle .mat-icon {
  min-height: fit-content;
  flex-shrink: 0;
}
.mat-mdc-slide-toggle .mat-mdc-slide-toggle-ripple,
.mat-mdc-slide-toggle .mdc-switch__ripple::after {
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  position: absolute;
  border-radius: 50%;
  pointer-events: none;
}
.mat-mdc-slide-toggle .mat-mdc-slide-toggle-ripple:not(:empty),
.mat-mdc-slide-toggle .mdc-switch__ripple::after:not(:empty) {
  transform: translateZ(0);
}
.mat-mdc-slide-toggle.mat-mdc-slide-toggle-focused .mat-focus-indicator::before {
  content: "";
}
.mat-mdc-slide-toggle .mat-internal-form-field {
  color: var(--%NS%mat-slide-toggle-label-text-color, var(--%NS%mat-sys-on-surface));
  font-family: var(--%NS%mat-slide-toggle-label-text-font, var(--%NS%mat-sys-body-medium-font));
  line-height: var(--%NS%mat-slide-toggle-label-text-line-height, var(--%NS%mat-sys-body-medium-line-height));
  font-size: var(--%NS%mat-slide-toggle-label-text-size, var(--%NS%mat-sys-body-medium-size));
  letter-spacing: var(--%NS%mat-slide-toggle-label-text-tracking, var(--%NS%mat-sys-body-medium-tracking));
  font-weight: var(--%NS%mat-slide-toggle-label-text-weight, var(--%NS%mat-sys-body-medium-weight));
}
.mat-mdc-slide-toggle .mat-ripple-element {
  opacity: 0.12;
}
.mat-mdc-slide-toggle .mat-focus-indicator::before {
  border-radius: 50%;
}
.mat-mdc-slide-toggle._mat-animation-noopable .mdc-switch__handle-track,
.mat-mdc-slide-toggle._mat-animation-noopable .mdc-switch__icon,
.mat-mdc-slide-toggle._mat-animation-noopable .mdc-switch__handle::before,
.mat-mdc-slide-toggle._mat-animation-noopable .mdc-switch__handle::after,
.mat-mdc-slide-toggle._mat-animation-noopable .mdc-switch__track::before,
.mat-mdc-slide-toggle._mat-animation-noopable .mdc-switch__track::after {
  transition: none;
}
.mat-mdc-slide-toggle .mdc-switch:enabled + .mdc-label {
  cursor: pointer;
}
.mat-mdc-slide-toggle .mdc-switch--disabled + label {
  color: var(--%NS%mat-slide-toggle-disabled-label-text-color, var(--%NS%mat-sys-on-surface));
}
.mat-mdc-slide-toggle label:empty {
  display: none;
}

.mat-slide-toggle-full-width {
  width: 100%;
}
.mat-slide-toggle-full-width .mat-internal-form-field {
  width: 100%;
  justify-content: space-between;
}
.mat-slide-toggle-full-width .mat-internal-form-field label {
  margin: 0;
  flex-grow: 1;
  text-align: end;
}
.mat-slide-toggle-full-width .mdc-form-field--align-end label {
  text-align: start;
}

.mat-mdc-slide-toggle-touch-target {
  position: absolute;
  top: 50%;
  left: 50%;
  height: var(--%NS%mat-slide-toggle-touch-target-size, 48px);
  width: 100%;
  transform: translate(-50%, -50%);
  display: var(--%NS%mat-slide-toggle-touch-target-display, block);
}
[dir=rtl] .mat-mdc-slide-toggle-touch-target {
  left: auto;
  right: 50%;
  transform: translate(50%, -50%);
}
`],encapsulation:2})})()}return t})();var Ae=(()=>{class t{static ɵfac=function(a){return new(a||t)};static ɵmod=ce({type:t});static ɵinj=oe({imports:[F,bt]})}return t})();var L=()=>[];var Ge=(t,n)=>n.key;function Ue(t,n){if(t&1){let e=_h();rr(0,`button`,12),to(`click`,function(){let l=Rc(e).$implicit,s=xl();return Ac(s.view.set(l.key))}),Ml(1),or()}if(t&2){let e=n.$implicit,a=xl();Ye$1(`active`,a.view()===e.key),pt(`aria-pressed`,a.view()===e.key)(`data-testid`,`view-`+e.key),qe$1(),fi(` `,e.label,` `)}}function We(t,n){t&1&&(rr(0,`p`,13),Ml(1,` Der Schalter erlaubt einer Regel, ohne Rückfrage zu buchen. Fällt etwas auf, fragt der Belegritter trotzdem. `),or())}function He(t,n){if(t&1&&Ml(0),t&2){let e=n.$implicit;uw(e.text)}}function Ze(t,n){if(t&1&&Ml(0),t&2){let e=n.$implicit;uw(e.meaning)}}function Qe(t,n){if(t&1){let e=_h();rr(0,`mat-slide-toggle`,21),to(`change`,function(l){Rc(e);let s=xl().$implicit,b=xl(2);return Ac(b.trust(s,l))}),or()}if(t&2){let e=xl().$implicit;Z_(`checked`,e.autonomous),Y_(`aria-label`,`Ohne Rückfrage buchen: `+e.text)}}function Ye(t,n){if(t&1){let e=_h();In(0,Qe,1,2,`mat-slide-toggle`,18),rr(1,`button`,19),to(`click`,function(){let l=Rc(e).$implicit,s=xl(2);return Ac(s.change(l))}),ui(2,`mat-icon`,20),or()}if(t&2){let e=n.$implicit;xn(e.autonomous!==void 0?0:-1),qe$1(),pt(`aria-label`,`Regel ändern: `+e.text)}}function Je(t,n){if(t&1&&(In(0,We,2,0,`p`,13),rr(1,`ui-data-list`,14),Dl(2,He,1,1,`ng-template`,15)(3,Ze,1,1,`ng-template`,16)(4,Ye,3,2,`ng-template`,17),or()),t&2){let e=xl();xn(e.books.rules.value()?.length?0:-1),qe$1(),Z_(`items`,e.books.rules.value()??cN(6,L))(`track`,e.track)(`loading`,e.books.rules.loading())(`failed`,e.books.rules.failed())(`searchFields`,e.searchFields)}}function Ke(t,n){if(t&1&&Ml(0),t&2){let e=n.$implicit;uw(e.text)}}function et(t,n){if(t&1&&Ml(0),t&2){let e=xl().$implicit;fi(` Anders gebucht: `,e.deviating.join(`; `),`. `)}}function tt(t,n){if(t&1&&(Ml(0),In(1,et,1,1)),t&2){let e=n.$implicit;fi(` `,e.why,` `),qe$1(),xn(e.deviating.length?1:-1)}}function nt(t,n){if(t&1){let e=_h();rr(0,`button`,24),to(`click`,function(){let l=Rc(e).$implicit,s=xl(2);return Ac(s.answer(l,!1))}),ui(1,`mat-icon`,25),or(),rr(2,`button`,26),to(`click`,function(){let l=Rc(e).$implicit,s=xl(2);return Ac(s.answer(l,!0))}),ui(3,`mat-icon`,27),or()}if(t&2){let e=n.$implicit,a=xl(2);Z_(`disabled`,a.answered().has(e.id)),pt(`aria-label`,`Nicht mehr vorschlagen: `+e.text),qe$1(2),Z_(`disabled`,a.answered().has(e.id)),pt(`aria-label`,`Regel übernehmen: `+e.text)}}function at(t,n){if(t&1&&(rr(0,`ui-data-list`,11),Dl(1,Ke,1,1,`ng-template`,22)(2,tt,2,2,`ng-template`,23)(3,nt,4,4,`ng-template`,17),or()),t&2){let e=xl();Z_(`items`,e.books.suggestions.value()??cN(4,L))(`track`,e.trackSuggestion)(`loading`,e.books.suggestions.loading())(`failed`,e.books.suggestions.failed())}}function it(t,n){if(t&1&&Ml(0),t&2){let e=n.$implicit;uw(e.text)}}function lt(t,n){if(t&1&&Ml(0),t&2){let e=n.$implicit,a=xl(2);uw(a.moment(e.at))}}function st(t,n){if(t&1){let e=_h();rr(0,`button`,31),to(`click`,function(){let l=Rc(e).$implicit,s=xl(2);return Ac(s.forget(l))}),ui(1,`mat-icon`,25),or()}if(t&2){let e=n.$implicit;pt(`aria-label`,`Vom Merkzettel löschen: `+e.text)}}function ct(t,n){if(t&1&&(rr(0,`p`,13),Ml(1,`Das hat der Belegritter sich gemerkt. Beim Buchen zählen nur deine Regeln.`),or(),rr(2,`ui-data-list`,28),Dl(3,it,1,1,`ng-template`,29)(4,lt,1,1,`ng-template`,30)(5,st,2,1,`ng-template`,17),or()),t&2){let e=xl();qe$1(2),Z_(`items`,e.books.notes.value()??cN(4,L))(`track`,e.trackNote)(`loading`,e.books.notes.loading())(`failed`,e.books.notes.failed())}}var $e=class t{books=f(Vu);live=f(SS);api=f(fr);sheet=f(U);ask=f(V);toast=f(Ku);view=R(f(kn).url.endsWith(`#merkzettel`)?`notes`:`rules`);views=he(()=>{let n=this.books.suggestions.value()?.length??0;return[{key:`rules`,label:`Deine Regeln`},{key:`suggestions`,label:n?`Vorschl\xE4ge (${n})`:`Vorschläge`},{key:`notes`,label:`Merkzettel`}]});track=n=>n.id;trackSuggestion=n=>n.id;trackNote=n=>n.id;moment=le$1;searchFields=[`text`,`meaning`];create(){this.openSheet(null)}async change(n){await Ot(this.openSheet(n).afterClosed())===`remove`&&await this.remove(n)}answered=R(/* @__PURE__ */ new Set);async trust(n,{checked:e,source:a}){let l=e?`Der Belegritter bucht danach jetzt ohne Rückfrage.`:`Der Belegritter zeigt dir jetzt wieder jeden Treffer.`;await this.run(this.api.trustRule(n.id,e),l)||(a.checked=!e),this.books.rules.reload()}async remove(n){if(!await this.ask.confirm({title:`Regel löschen?`,message:`\u201E${n.text}\u201C

Der Belegritter richtet sich ab dann nicht mehr danach. Schon gebuchte Belege bleiben, wie sie sind. Zur\xFCcknehmen l\xE4sst sich das nicht.`,confirmText:`Regel löschen`,type:`danger`}))return;let a=await this.run(this.api.deleteRule(n.id),`Die Regel ist gelöscht.`);this.books.reload([`rules`,`suggestions`]),a&&await this.offerReview()}async answer(n,e){if(this.answered().has(n.id))return;this.answered.update(l=>new Set(l).add(n.id)),await this.run(this.api.answerSuggestion(n.id,e),e?`Die Regel gilt ab jetzt.`:`Das schlage ich dir nicht mehr vor.`)||this.answered.update(l=>new Set([...l].filter(s=>s!==n.id))),this.books.reload([`rules`,`suggestions`])}async forget(n){await this.ask.confirm({title:`Vom Merkzettel löschen?`,message:`\u201E${n.text}\u201C

Im Gespr\xE4ch bleibt dein Satz stehen. Zur\xFCcknehmen l\xE4sst sich das nicht.`,confirmText:`Löschen`,type:`danger`})&&(await this.run(this.api.deleteNote(n.id),`Der Eintrag ist gelöscht.`),this.books.reload([`notes`]))}openSheet(n){let e=l({title:n?`Regel ändern`:`Neue Regel`,intro:`Schreib auf, was der Belegritter sich merken soll, so wie du es jemandem erklären würdest. Im Gespräch zeigt er dir, wie er dich verstanden hat.`,label:`Deine Regel`,placeholder:`Tankquittungen unter 10 € sind immer privat.`,ask:a=>n?`\xC4ndere die Regel \u201E${n.text}\u201C. Neu soll sie hei\xDFen: ${a}`:`Neue Regel: ${a}`},n?{text:n.text,remove:`Regel löschen`}:{});return this.sheet.open(Z,e,{width:`520px`})}async offerReview(){if(this.live.blocked(`reviewBookings`))return;await this.ask.confirm({title:`Gebuchte Belege abgleichen?`,message:`Der Belegritter kann nachsehen, welche seiner Buchungen nicht mehr zu deinen Regeln passen. Er fragt dich dann zu jeder einzeln und ändert vorher nichts.`,confirmText:`Buchungen abgleichen`,type:`primary`})&&await this.live.start(`reviewBookings`)}async run(n,e){try{return await Ot(n),this.toast.success(e),!0}catch(a){return this.toast.error(pr(a)),!1}}static ɵfac=function(e){return new(e||t)};static ɵcmp=pe({type:t,selectors:[[`app-rules`]],decls:16,vars:4,consts:[[`title`,`Regeln`,`subtitle`,`Danach bucht der Belegritter. Du sagst sie in deinen eigenen Worten.`],[`page-actions`,``,`job`,`reviewBookings`],[`page-actions`,``,`job`,`suggestRules`],[`page-actions`,``,`type`,`button`,`matButton`,`filled`,`data-testid`,`rule-new`,3,`click`],[`svgIcon`,`add`,`aria-hidden`,`true`],[`page-banner`,``,`what`,`Die Regeln`,3,`source`],[`page-banner`,``,`what`,`Die Vorschläge`,3,`source`],[`page-banner`,``,`what`,`Die Notizen`,3,`source`],[1,`section-actions`],[`role`,`group`,`aria-label`,`Regeln, Vorschläge oder Merkzettel`,1,`ui-seg`],[`type`,`button`,1,`ui-seg-btn`,3,`active`],[`data-testid`,`suggestions`,`emptyTitle`,`Kein Vorschlag offen.`,`emptyHint`,`Mit „Vorschläge suchen“ schaut der Belegritter, wie du bisher gebucht hast.`,`emptyIcon`,`checklist`,`label`,`Vorschläge`,3,`items`,`track`,`loading`,`failed`],[`type`,`button`,1,`ui-seg-btn`,3,`click`],[1,`muted`],[`data-testid`,`rules`,`searchable`,``,`searchLabel`,`In Regeln suchen`,`showCount`,``,`countLabel`,`Regeln`,`countLabelSingular`,`Regel`,`emptyTitle`,`Noch keine Regel.`,`emptyHint`,`Leg oben deine erste an, etwa: Rechnungen vom Telefonanbieter sind immer Telekommunikation.`,`emptyImage`,`figuren/ritter.webp`,`label`,`Regeln`,3,`items`,`track`,`loading`,`failed`,`searchFields`],[`uiCol`,`text`,`label`,`Du sagst`,`role`,`primary`],[`uiCol`,`meaning`,`label`,`Der Belegritter versteht`,`role`,`secondary`],[`uiRowActions`,``],[`title`,`Ohne Rückfrage buchen`,`data-testid`,`rule-trust`,3,`checked`,`aria-label`],[`type`,`button`,`matIconButton`,``,`title`,`Regel ändern`,`data-testid`,`rule-change`,3,`click`],[`svgIcon`,`edit`,`aria-hidden`,`true`],[`title`,`Ohne Rückfrage buchen`,`data-testid`,`rule-trust`,3,`change`,`checked`,`aria-label`],[`uiCol`,`text`,`label`,`Vorschlag`,`role`,`primary`],[`uiCol`,`why`,`label`,`Warum`,`role`,`secondary`],[`type`,`button`,`matIconButton`,``,`title`,`Nicht mehr vorschlagen`,`data-testid`,`suggestion-decline`,3,`click`,`disabled`],[`svgIcon`,`close`,`aria-hidden`,`true`],[`type`,`button`,`matIconButton`,``,`title`,`Regel übernehmen`,`data-testid`,`suggestion-accept`,3,`click`,`disabled`],[`svgIcon`,`check`,`aria-hidden`,`true`],[`data-testid`,`notes`,`emptyTitle`,`Noch nichts gemerkt.`,`emptyHint`,`Sag im Gespräch zum Beispiel: Merk dir, der Steuerberater will alles bis zum 10. haben.`,`emptyIcon`,`checklist`,`label`,`Merkzettel`,3,`items`,`track`,`loading`,`failed`],[`uiCol`,`text`,`label`,`Notiz`,`role`,`primary`],[`uiCol`,`at`,`label`,`Gemerkt am`,`role`,`secondary`],[`type`,`button`,`matIconButton`,``,`title`,`Vom Merkzettel löschen`,`data-testid`,`note-delete`,3,`click`]],template:function(e,a){e&1&&(rr(0,`ui-page`,0),ui(1,`app-job-button`,1)(2,`app-job-button`,2),rr(3,`button`,3),to(`click`,function(){return a.create()}),ui(4,`mat-icon`,4),Ml(5,` Neue Regel `),or(),ui(6,`app-load-error`,5)(7,`app-load-error`,6)(8,`app-load-error`,7),rr(9,`div`,8)(10,`div`,9),vM(11,Ue,2,5,`button`,10,Ge),or()(),In(13,Je,5,7)(14,at,4,5,`ui-data-list`,11)(15,ct,6,5),or()),e&2&&(qe$1(6),Z_(`source`,a.books.rules),qe$1(),Z_(`source`,a.books.suggestions),qe$1(),Z_(`source`,a.books.notes),qe$1(3),yM(a.views()),qe$1(2),xn(a.view()===`rules`?13:a.view()===`suggestions`?14:15))},dependencies:[hO,WD,uO,V7,B7,Ae,F,at$1,hi,we,De,B,v$1],encapsulation:2})};export{$e as RulesPage};