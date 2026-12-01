package com.BEPerfectSquat.BEPerfectSquat.domain.exception;

import com.BEPerfectSquat.BEPerfectSquat.domain.enums.AnalysisErrorCode;

// El servicio de análisis no devolvió resultados; el código explica por qué
public class AnalysisFailedException extends RuntimeException {
    private final AnalysisErrorCode code;

    public AnalysisFailedException(AnalysisErrorCode code, String message, Throwable cause) {
        super(message, cause);
        this.code = code;
    }

    public AnalysisErrorCode getCode() {
        return code;
    }
}
