package com.BEPerfectSquat.BEPerfectSquat.domain.enums;

// Motivo por el que una sesión acabó en ERROR; la web lo traduce a un mensaje para el usuario
public enum AnalysisErrorCode {
    VIDEO_TOO_LONG,
    NO_VIDEO_TRACK,
    VIDEO_UNREADABLE,
    NO_PERSON_DETECTED,
    ANALYSIS_TIMEOUT,
    ANALYSIS_INTERRUPTED,
    ANALYSIS_FAILED
}
