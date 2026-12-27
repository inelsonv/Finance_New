import React, { useEffect, useId, useState } from "react";
import {
  AVATAR_UPDATED_EVENT,
  BG_COLORS,
  DEFAULT_AVATAR_CONFIG,
  EYE_COLORS,
  HAIR_COLORS,
  OUTFIT_COLORS,
  SKIN_TONES,
  guardarAvatarLocal,
  leerAvatarLocal,
  normalizarAvatarConfig,
} from "../lib/avatarConfig";
import { watchPerfilPersonal } from "../lib/db";

function buscar(lista, id) {
  return lista.find((x) => x.id === id) || lista[0];
}

export function useUserAvatar() {
  const [avatarConfig, setAvatarConfig] = useState(
    () => leerAvatarLocal() || DEFAULT_AVATAR_CONFIG
  );

  useEffect(() => {
    const onLocalUpdate = (e) => {
      if (e?.detail) {
        setAvatarConfig(normalizarAvatarConfig(e.detail));
      } else {
        const stored = leerAvatarLocal();
        if (stored) setAvatarConfig(stored);
      }
    };
    const onStorage = () => {
      const stored = leerAvatarLocal();
      if (stored) setAvatarConfig(stored);
    };

    window.addEventListener(AVATAR_UPDATED_EVENT, onLocalUpdate);
    window.addEventListener("storage", onStorage);

    const unsub = watchPerfilPersonal(
      (perfil) => {
        if (perfil?.avatarConfig) {
          const normalized = normalizarAvatarConfig(perfil.avatarConfig);
          setAvatarConfig(normalized);
          try {
            localStorage.setItem("smart-finance-user-avatar-v1", JSON.stringify(normalized));
          } catch {
            // ignore storage errors
          }
        }
      },
      () => {}
    );

    return () => {
      window.removeEventListener(AVATAR_UPDATED_EVENT, onLocalUpdate);
      window.removeEventListener("storage", onStorage);
      if (unsub) unsub();
    };
  }, []);

  return avatarConfig;
}

export function syncUserAvatarLocal(config) {
  guardarAvatarLocal(config);
}

function renderBackHair(cabello, hair) {
  switch (cabello) {
    case "largo":
      return (
        <g>
          <path
            d="M48 92 C44 50 70 30 100 30 C130 30 156 50 152 92 L157 174 C146 184 134 186 124 182 L124 138 L76 138 L76 182 C66 186 54 184 43 174 Z"
            fill={hair.fill}
          />
          <path
            d="M52 102 C50 132 48 156 47 172"
            stroke={hair.highlight}
            strokeWidth="4"
            strokeLinecap="round"
            opacity="0.35"
          />
          <path
            d="M148 102 C150 132 152 156 153 172"
            stroke={hair.highlight}
            strokeWidth="4"
            strokeLinecap="round"
            opacity="0.35"
          />
        </g>
      );
    case "bob":
      return (
        <path
          d="M48 94 C45 50 70 30 100 30 C130 30 155 50 152 94 L154 140 C145 150 134 152 126 146 L124 128 L76 128 L74 146 C66 152 55 150 46 140 Z"
          fill={hair.fill}
        />
      );
    case "ondulado":
      return (
        <path
          d="M47 96 C44 52 70 30 100 30 C130 30 156 52 153 96 C158 112 151 126 154 142 C146 152 134 152 127 144 L73 144 C66 152 54 152 46 142 C49 126 42 112 47 96 Z"
          fill={hair.fill}
        />
      );
    case "rizado":
      return (
        <g fill={hair.fill}>
          <circle cx="54" cy="72" r="22" />
          <circle cx="146" cy="72" r="22" />
          <circle cx="46" cy="100" r="20" />
          <circle cx="154" cy="100" r="20" />
          <circle cx="52" cy="128" r="19" />
          <circle cx="148" cy="128" r="19" />
          <circle cx="72" cy="46" r="22" />
          <circle cx="100" cy="40" r="24" />
          <circle cx="128" cy="46" r="22" />
        </g>
      );
    case "afro":
      return (
        <g>
          <circle cx="100" cy="78" r="64" fill={hair.fill} />
          <circle cx="52" cy="68" r="26" fill={hair.fill} />
          <circle cx="148" cy="68" r="26" fill={hair.fill} />
          <circle cx="72" cy="36" r="25" fill={hair.fill} />
          <circle cx="128" cy="36" r="25" fill={hair.fill} />
          <circle cx="100" cy="28" r="26" fill={hair.fill} />
          <circle cx="48" cy="96" r="22" fill={hair.fill} />
          <circle cx="152" cy="96" r="22" fill={hair.fill} />
        </g>
      );
    case "mono":
      return (
        <g>
          <circle cx="100" cy="26" r="22" fill={hair.fill} />
          <path
            d="M84 22 C92 14 108 14 116 22"
            stroke={hair.highlight}
            strokeWidth="3.5"
            strokeLinecap="round"
            fill="none"
            opacity="0.45"
          />
          <rect x="85" y="40" width="30" height="6" rx="3" fill="#10B981" />
        </g>
      );
    case "coleta":
      return (
        <g>
          <path
            d="M138 66 C162 66 172 90 166 124 C162 144 152 158 140 164 C138 144 142 122 138 96 Z"
            fill={hair.fill}
          />
          <path
            d="M150 86 C158 104 156 128 148 148"
            stroke={hair.highlight}
            strokeWidth="3.5"
            strokeLinecap="round"
            fill="none"
            opacity="0.38"
          />
          <circle cx="140" cy="70" r="6" fill="#10B981" />
        </g>
      );
    default:
      return null;
  }
}

function renderFrontHair(cabello, hair, hasHat) {
  if (cabello === "rapado") return null;

  if (hasHat) {
    // Recorta ligeramente el flequillo para que la gorra siente natural
    if (cabello === "largo" || cabello === "bob" || cabello === "ondulado") {
      return (
        <path
          d="M56 78 C60 72 68 70 72 78 L66 112 C58 106 54 92 56 78 Z M144 78 C140 72 132 70 128 78 L134 112 C142 106 146 92 144 78 Z"
          fill={hair.fill}
        />
      );
    }
    return null;
  }

  switch (cabello) {
    case "corto":
      return (
        <g>
          <path
            d="M55 96 C53 60 71 38 101 38 C131 38 147 58 145 96 C141 82 136 74 128 69 C117 75 99 76 80 71 C69 75 61 84 55 96 Z"
            fill={hair.fill}
          />
          <path
            d="M78 52 C92 46 112 46 126 54"
            stroke={hair.highlight}
            strokeWidth="4"
            strokeLinecap="round"
            fill="none"
            opacity="0.4"
          />
        </g>
      );
    case "fade":
      return (
        <g>
          <path
            d="M60 80 C59 54 74 37 100 37 C126 37 141 54 140 80 C134 69 124 63 100 63 C76 63 66 69 60 80 Z"
            fill={hair.fill}
          />
          <path
            d="M76 48 C90 43 110 43 124 48"
            stroke={hair.highlight}
            strokeWidth="3.5"
            strokeLinecap="round"
            fill="none"
            opacity="0.45"
          />
        </g>
      );
    case "ondulado":
      return (
        <g>
          <path
            d="M54 98 C50 56 71 35 100 35 C129 35 150 56 146 98 C141 80 132 69 118 66 C106 76 85 78 68 70 C61 77 57 86 54 98 Z"
            fill={hair.fill}
          />
          <path
            d="M74 52 C88 45 108 46 124 56"
            stroke={hair.highlight}
            strokeWidth="4"
            strokeLinecap="round"
            fill="none"
            opacity="0.4"
          />
        </g>
      );
    case "rizado":
      return (
        <g fill={hair.fill}>
          <circle cx="67" cy="60" r="14" />
          <circle cx="84" cy="52" r="15" />
          <circle cx="102" cy="50" r="15" />
          <circle cx="120" cy="53" r="14" />
          <circle cx="134" cy="62" r="13" />
          <path
            d="M78 46 C92 40 112 40 124 48"
            stroke={hair.highlight}
            strokeWidth="3"
            strokeLinecap="round"
            fill="none"
            opacity="0.35"
          />
        </g>
      );
    case "afro":
      return (
        <g>
          <path
            d="M58 84 C61 62 77 52 100 52 C123 52 139 62 142 84 C135 72 121 66 100 66 C79 66 65 72 58 84 Z"
            fill={hair.fill}
          />
          <path
            d="M72 44 C88 35 112 35 128 44"
            stroke={hair.highlight}
            strokeWidth="3.5"
            strokeLinecap="round"
            fill="none"
            opacity="0.3"
          />
        </g>
      );
    case "largo":
    case "bob":
      return (
        <g>
          <path
            d="M53 102 C51 58 72 36 100 36 C128 36 149 58 147 102 C142 80 131 66 112 61 C104 70 86 73 68 68 C60 76 56 88 53 102 Z"
            fill={hair.fill}
          />
          <path
            d="M72 50 C88 43 108 44 125 53"
            stroke={hair.highlight}
            strokeWidth="3.8"
            strokeLinecap="round"
            fill="none"
            opacity="0.38"
          />
        </g>
      );
    case "mono":
    case "coleta":
      return (
        <g>
          <path
            d="M56 92 C55 56 74 38 100 38 C126 38 145 56 144 92 C139 76 127 65 100 64 C73 65 61 76 56 92 Z"
            fill={hair.fill}
          />
          <path
            d="M76 51 C90 45 110 45 124 51"
            stroke={hair.highlight}
            strokeWidth="3.5"
            strokeLinecap="round"
            fill="none"
            opacity="0.38"
          />
        </g>
      );
    default:
      return null;
  }
}

function renderEyebrows(cejas, hairColor) {
  const stroke = hairColor.fill;
  switch (cejas) {
    case "arqueadas":
      return (
        <g fill="none" stroke={stroke} strokeWidth="3.2" strokeLinecap="round">
          <path d="M70 83 Q81 76 91 82" />
          <path d="M109 82 Q119 76 130 83" />
        </g>
      );
    case "gruesas":
      return (
        <g fill="none" stroke={stroke} strokeWidth="5.2" strokeLinecap="round">
          <path d="M70 82 Q81 79 91 81" />
          <path d="M109 81 Q119 79 130 82" />
        </g>
      );
    case "suaves":
      return (
        <g fill="none" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" opacity="0.88">
          <path d="M72 83 Q81 80 90 82" />
          <path d="M110 82 Q119 80 128 83" />
        </g>
      );
    case "natural":
    default:
      return (
        <g fill="none" stroke={stroke} strokeWidth="3.6" strokeLinecap="round">
          <path d="M71 82 Q81 78.5 91 81.5" />
          <path d="M109 81.5 Q119 78.5 129 82" />
        </g>
      );
  }
}

function renderSingleEye(cx, cy, style, irisColor) {
  if (style === "alegres") {
    return (
      <path
        d={`M${cx - 8} ${cy + 2} Q${cx} ${cy - 7} ${cx + 8} ${cy + 2}`}
        fill="none"
        stroke="#221D1A"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
    );
  }

  if (style === "grandes") {
    return (
      <g>
        <ellipse cx={cx} cy={cy} rx="8.5" ry="7.2" fill="#FFFFFF" />
        <circle cx={cx} cy={cy + 0.3} r="5" fill={irisColor} />
        <circle cx={cx} cy={cy + 0.5} r="2.6" fill="#141518" />
        <circle cx={cx + 2.2} cy={cy - 1.8} r="1.5" fill="#FFFFFF" />
        <path
          d={`M${cx - 8.8} ${cy - 1} Q${cx} ${cy - 9} ${cx + 8.8} ${cy - 1}`}
          fill="none"
          stroke="#221D1A"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </g>
    );
  }

  if (style === "almendra") {
    return (
      <g>
        <path
          d={`M${cx - 9.5} ${cy} Q${cx} ${cy - 7.5} ${cx + 9.5} ${cy} Q${cx} ${cy + 6.5} ${cx - 9.5} ${cy} Z`}
          fill="#FFFFFF"
        />
        <circle cx={cx} cy={cy} r="4.3" fill={irisColor} />
        <circle cx={cx} cy={cy} r="2.2" fill="#141518" />
        <circle cx={cx + 1.8} cy={cy - 1.5} r="1.2" fill="#FFFFFF" />
        <path
          d={`M${cx - 10} ${cy - 0.5} Q${cx} ${cy - 8} ${cx + 10} ${cy - 0.5}`}
          fill="none"
          stroke="#221D1A"
          strokeWidth="2.3"
          strokeLinecap="round"
        />
      </g>
    );
  }

  if (style === "relajados") {
    return (
      <g>
        <ellipse cx={cx} cy={cy + 1} rx="7.6" ry="4.6" fill="#FFFFFF" />
        <circle cx={cx} cy={cy + 1} r="3.6" fill={irisColor} />
        <circle cx={cx} cy={cy + 1} r="1.9" fill="#141518" />
        <circle cx={cx + 1.5} cy={cy - 0.3} r="1" fill="#FFFFFF" />
        <path
          d={`M${cx - 8.5} ${cy - 1.5} Q${cx} ${cy - 4} ${cx + 8.5} ${cy - 1.5}`}
          fill="none"
          stroke="#221D1A"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </g>
    );
  }

  // natural
  return (
    <g>
      <ellipse cx={cx} cy={cy} rx="7.8" ry="5.8" fill="#FFFFFF" />
      <circle cx={cx} cy={cy} r="4.3" fill={irisColor} />
      <circle cx={cx} cy={cy} r="2.2" fill="#141518" />
      <circle cx={cx + 1.9} cy={cy - 1.6} r="1.3" fill="#FFFFFF" />
      <path
        d={`M${cx - 8.2} ${cy - 1} Q${cx} ${cy - 7.5} ${cx + 8.2} ${cy - 1}`}
        fill="none"
        stroke="#221D1A"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </g>
  );
}

function renderEyes(ojos, eyeColor) {
  if (ojos === "guino") {
    return (
      <g>
        {renderSingleEye(81, 95, "natural", eyeColor.fill)}
        <path
          d="M111 95 Q119 90 127 95"
          fill="none"
          stroke="#221D1A"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      </g>
    );
  }
  return (
    <g>
      {renderSingleEye(81, 95, ojos, eyeColor.fill)}
      {renderSingleEye(119, 95, ojos, eyeColor.fill)}
    </g>
  );
}

function renderBeard(barba, hairColor) {
  if (barba === "ninguna") return null;
  switch (barba) {
    case "sombra":
      return (
        <path
          d="M61 108 C61 132 78 147 100 147 C122 147 139 132 139 108 C134 117 123 123 100 123 C77 123 66 117 61 108 Z"
          fill={hairColor.fill}
          opacity="0.22"
        />
      );
    case "completa":
      return (
        <path
          d="M59 102 C58 134 76 151 100 151 C124 151 142 134 141 102 C136 112 128 117 118 117 C113 113 106 112 100 112 C94 112 87 113 82 117 C72 117 64 112 59 102 Z"
          fill={hairColor.fill}
          opacity="0.92"
        />
      );
    case "candado":
      return (
        <path
          d="M84 118 C88 113 112 113 116 118 C117 135 110 147 100 147 C90 147 83 135 84 118 Z"
          fill={hairColor.fill}
          opacity="0.9"
        />
      );
    case "bigote":
      return (
        <path
          d="M85 117 C91 112 97 113 100 115 C103 113 109 112 115 117 C110 119 104 119 100 118 C96 119 90 119 85 117 Z"
          fill={hairColor.fill}
        />
      );
    default:
      return null;
  }
}

function renderMouth(boca, hasFullBeard) {
  const strokeColor = hasFullBeard ? "#F6ECE6" : "#6B3832";
  switch (boca) {
    case "alegre":
      return (
        <g>
          <path
            d="M87 120 Q100 135 113 120 Z"
            fill="#8D3B3B"
            stroke={strokeColor}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path d="M89.5 121.2 Q100 125 110.5 121.2 Z" fill="#FFFFFF" />
        </g>
      );
    case "serena":
      return (
        <path
          d="M91 122 Q100 126.5 109 122"
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      );
    case "confiada":
      return (
        <path
          d="M90 123 Q102 126 112 119"
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      );
    case "neutral":
      return (
        <path
          d="M92 123 L108 123"
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      );
    case "sorpresa":
      return (
        <ellipse
          cx="100"
          cy="123"
          rx="4.6"
          ry="5.4"
          fill="#8D3B3B"
          stroke={strokeColor}
          strokeWidth="1.8"
        />
      );
    case "sonrisa":
    default:
      return (
        <path
          d="M88 120.5 Q100 130.5 112 120.5"
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.9"
          strokeLinecap="round"
        />
      );
  }
}

function renderGlasses(lentes) {
  if (lentes === "ninguno") return null;
  switch (lentes) {
    case "redondos":
      return (
        <g fill="none" stroke="#24272D" strokeWidth="2.6">
          <circle cx="80" cy="95" r="14" fill="rgba(255,255,255,0.12)" />
          <circle cx="120" cy="95" r="14" fill="rgba(255,255,255,0.12)" />
          <path d="M94 94 Q100 91 106 94" />
          <path d="M58 93 L66 94 M134 94 L142 93" strokeWidth="2.2" />
        </g>
      );
    case "cuadrados":
      return (
        <g fill="none" stroke="#1E2025" strokeWidth="2.8">
          <rect x="65" y="84" width="29" height="21" rx="6" fill="rgba(255,255,255,0.12)" />
          <rect x="106" y="84" width="29" height="21" rx="6" fill="rgba(255,255,255,0.12)" />
          <path d="M94 92 L106 92" />
          <path d="M57 91 L65 91 M135 91 L143 91" strokeWidth="2.2" />
        </g>
      );
    case "sol":
      return (
        <g>
          <rect x="64" y="84" width="31" height="21" rx="7" fill="#17181C" stroke="#2C2F36" strokeWidth="2.2" />
          <rect x="105" y="84" width="31" height="21" rx="7" fill="#17181C" stroke="#2C2F36" strokeWidth="2.2" />
          <path d="M95 91 L105 91" stroke="#2C2F36" strokeWidth="2.6" />
          <path d="M57 90 L64 90 M136 90 L143 90" stroke="#2C2F36" strokeWidth="2.4" />
          <path d="M70 89 L78 99 M111 89 L119 99" stroke="rgba(255,255,255,0.28)" strokeWidth="2.6" strokeLinecap="round" />
        </g>
      );
    case "aviador":
      return (
        <g>
          <path
            d="M65 86 L95 86 L93 102 C91 108 82 110 74 107 C67 104 64 96 65 86 Z"
            fill="rgba(26, 46, 54, 0.42)"
            stroke="#C89D52"
            strokeWidth="2.2"
          />
          <path
            d="M135 86 L105 86 L107 102 C109 108 118 110 126 107 C133 104 136 96 135 86 Z"
            fill="rgba(26, 46, 54, 0.42)"
            stroke="#C89D52"
            strokeWidth="2.2"
          />
          <path d="M92 86 L108 86 M94 91 Q100 89 106 91" stroke="#C89D52" strokeWidth="2" fill="none" />
        </g>
      );
    default:
      return null;
  }
}

function renderOutfit(ropa, outfitColor, skin) {
  return (
    <g>
      {/* Silueta de hombros */}
      <path
        d="M36 206 C41 168 68 155 100 155 C132 155 159 168 164 206 Z"
        fill={outfitColor.fill}
      />
      {/* Cuello */}
      <rect x="86" y="132" width="28" height="30" rx="12" fill={skin.fill} />
      <path d="M86 142 Q100 153 114 142 L114 134 L86 134 Z" fill={skin.shadow} opacity="0.55" />

      {ropa === "camiseta" && (
        <path
          d="M80 156 Q100 173 120 156"
          fill="none"
          stroke={outfitColor.dark}
          strokeWidth="5"
          strokeLinecap="round"
        />
      )}

      {ropa === "cuelloAlto" && (
        <g>
          <rect x="82" y="143" width="36" height="20" rx="7" fill={outfitColor.dark} />
          <path
            d="M91 146 V160 M100 146 V160 M109 146 V160"
            stroke={outfitColor.fill}
            strokeWidth="1.8"
            opacity="0.45"
          />
        </g>
      )}

      {ropa === "hoodie" && (
        <g>
          <path
            d="M73 158 Q100 178 127 158 L122 151 Q100 167 78 151 Z"
            fill={outfitColor.dark}
          />
          <path
            d="M92 167 L90 192 M108 167 L110 192"
            stroke="#F4F4F5"
            strokeWidth="2.6"
            strokeLinecap="round"
            opacity="0.9"
          />
        </g>
      )}

      {ropa === "blazer" && (
        <g>
          <path d="M86 155 L100 185 L114 155 Z" fill="#F4F4F5" />
          <path d="M77 156 L99 194 L87 194 L70 165 Z" fill={outfitColor.dark} />
          <path d="M123 156 L101 194 L113 194 L130 165 Z" fill={outfitColor.dark} />
        </g>
      )}
    </g>
  );
}

function renderEarAccessories(accesorio) {
  if (accesorio === "aretes") {
    return (
      <g fill="#E5B95C">
        <circle cx="55.5" cy="113" r="3.4" />
        <circle cx="144.5" cy="113" r="3.4" />
      </g>
    );
  }
  if (accesorio === "argollas") {
    return (
      <g fill="none" stroke="#E5B95C" strokeWidth="2.6">
        <circle cx="54" cy="116" r="5.5" />
        <circle cx="146" cy="116" r="5.5" />
      </g>
    );
  }
  return null;
}

function renderHeadAccessory(accesorio, outfitColor) {
  if (accesorio === "audifonos") {
    return (
      <g>
        <path
          d="M49 96 C49 48 70 30 100 30 C130 30 151 48 151 96"
          fill="none"
          stroke="#262930"
          strokeWidth="8"
          strokeLinecap="round"
        />
        <rect x="42" y="84" width="14" height="32" rx="7" fill="#262930" />
        <rect x="144" y="84" width="14" height="32" rx="7" fill="#262930" />
        <rect x="45" y="90" width="4" height="20" rx="2" fill="#10B981" />
        <rect x="151" y="90" width="4" height="20" rx="2" fill="#10B981" />
      </g>
    );
  }
  if (accesorio === "gorra") {
    return (
      <g>
        <path
          d="M54 74 C56 42 75 30 100 30 C125 30 144 42 146 74 Z"
          fill={outfitColor.fill}
        />
        <path
          d="M52 72 C76 62 128 62 154 74 C156 79 144 82 120 79 C96 76 70 78 52 76 Z"
          fill={outfitColor.dark}
        />
        <circle cx="100" cy="31" r="3.5" fill={outfitColor.dark} />
      </g>
    );
  }
  return null;
}

export default function UserAvatar({
  config,
  size = 42,
  className = "",
  style = undefined,
  alt = "Mi avatar",
}) {
  const uid = useId().replace(/:/g, "");
  const liveConfig = useUserAvatar();
  const resolved = normalizarAvatarConfig(config || liveConfig);

  const skin = buscar(SKIN_TONES, resolved.piel);
  const hair = buscar(HAIR_COLORS, resolved.colorCabello);
  const eyeColor = buscar(EYE_COLORS, resolved.colorOjos);
  const outfitColor = buscar(OUTFIT_COLORS, resolved.colorRopa);
  const bg = buscar(BG_COLORS, resolved.fondo);
  const hasHat = resolved.accesorio === "gorra";
  const hasFullBeard = resolved.barba === "completa" || resolved.barba === "candado";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 200 200"
      role="img"
      aria-label={alt}
      className={className}
      style={{
        display: "block",
        borderRadius: "50%",
        flexShrink: 0,
        ...style,
      }}
    >
      <defs>
        <radialGradient id={`av-bg-${uid}`} cx="50%" cy="38%" r="68%">
          <stop offset="0%" stopColor={bg.fill} />
          <stop offset="100%" stopColor={bg.accent} />
        </radialGradient>
        <clipPath id={`av-clip-${uid}`}>
          <circle cx="100" cy="100" r="100" />
        </clipPath>
      </defs>

      <g clipPath={`url(#av-clip-${uid})`}>
        {/* Fondo */}
        <rect width="200" height="200" fill={`url(#av-bg-${uid})`} />

        {/* Cabello trasero */}
        {renderBackHair(resolved.cabello, hair)}

        {/* Hombros, cuello y vestimenta */}
        {renderOutfit(resolved.ropa, outfitColor, skin)}

        {/* Orejas */}
        <g>
          <ellipse cx="57" cy="103" rx="8.5" ry="12" fill={skin.fill} />
          <ellipse cx="143" cy="103" rx="8.5" ry="12" fill={skin.fill} />
          <path d="M55 99 Q53 104 56 108" stroke={skin.shadow} strokeWidth="2.2" fill="none" strokeLinecap="round" />
          <path d="M145 99 Q147 104 144 108" stroke={skin.shadow} strokeWidth="2.2" fill="none" strokeLinecap="round" />
        </g>

        {/* Aretes / argollas */}
        {renderEarAccessories(resolved.accesorio)}

        {/* Rostro */}
        <path
          d="M58 95 C58 58 76 45 100 45 C124 45 142 58 142 95 C142 126 124 146 100 146 C76 146 58 126 58 95 Z"
          fill={skin.fill}
        />

        {/* Rubor sutil */}
        <ellipse cx="73" cy="110" rx="8.5" ry="4.5" fill={skin.blush} opacity="0.28" />
        <ellipse cx="127" cy="110" rx="8.5" ry="4.5" fill={skin.blush} opacity="0.28" />

        {/* Barba */}
        {renderBeard(resolved.barba, hair)}

        {/* Cejas */}
        {renderEyebrows(resolved.cejas, hair)}

        {/* Ojos */}
        {renderEyes(resolved.ojos, eyeColor)}

        {/* Nariz */}
        <path
          d="M99 95 Q96 106 102 108.5"
          fill="none"
          stroke={skin.shadow}
          strokeWidth="2.6"
          strokeLinecap="round"
        />

        {/* Boca */}
        {renderMouth(resolved.boca, hasFullBeard)}

        {/* Cabello frontal */}
        {renderFrontHair(resolved.cabello, hair, hasHat)}

        {/* Lentes */}
        {renderGlasses(resolved.lentes)}

        {/* Accesorios de cabeza (audífonos / gorra) */}
        {renderHeadAccessory(resolved.accesorio, outfitColor)}
      </g>
    </svg>
  );
}
