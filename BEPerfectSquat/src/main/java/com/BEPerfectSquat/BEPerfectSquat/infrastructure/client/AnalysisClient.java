package com.BEPerfectSquat.BEPerfectSquat.infrastructure.client;

import java.net.SocketTimeoutException;
import java.util.Locale;
import java.util.Set;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;

import com.BEPerfectSquat.BEPerfectSquat.domain.enums.AnalysisErrorCode;
import com.BEPerfectSquat.BEPerfectSquat.domain.enums.ExerciseType;
import com.BEPerfectSquat.BEPerfectSquat.domain.exception.AnalysisFailedException;
import com.BEPerfectSquat.BEPerfectSquat.domain.model.AnalysisParameters;
import com.BEPerfectSquat.BEPerfectSquat.infrastructure.client.dto.PythonAnalysisRequest;
import com.BEPerfectSquat.BEPerfectSquat.infrastructure.client.dto.PythonAnalysisResponse;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

@Component
public class AnalysisClient {
    // Códigos que el servicio de Python puede devolver en un 422 {"detail": {"code": ...}}
    private static final Set<AnalysisErrorCode> PYTHON_CODES = Set.of(
            AnalysisErrorCode.VIDEO_TOO_LONG,
            AnalysisErrorCode.NO_VIDEO_TRACK,
            AnalysisErrorCode.VIDEO_UNREADABLE,
            AnalysisErrorCode.NO_PERSON_DETECTED,
            AnalysisErrorCode.ANALYSIS_TIMEOUT);

    private static final ObjectMapper JSON = new ObjectMapper();

    private final RestTemplate restTemplate;
    private final String pythonServiceUrl;

    public AnalysisClient(
            RestTemplate restTemplate,
            @Value("${python.service.url}") String pythonServiceUrl) {
        this.restTemplate = restTemplate;
        this.pythonServiceUrl = pythonServiceUrl;
    }

    /** @throws AnalysisFailedException with the reason when the analysis gives no results */
    public PythonAnalysisResponse analyzeVideo(Long sessionId, String videoFilePath, ExerciseType exerciseType,
                                               AnalysisParameters parameters) {
        PythonAnalysisRequest request = new PythonAnalysisRequest();
        request.setSessionId(sessionId);
        request.setVideoFilePath(videoFilePath);
        request.setExerciseType(exerciseType.name());
        request.setWeightKg(parameters.weightKg());
        request.setBodyWeightKg(parameters.bodyWeightKg());
        request.setHeightCm(parameters.heightCm());

        try {
            ResponseEntity<PythonAnalysisResponse> response = restTemplate.postForEntity(
                    pythonServiceUrl + "/analyze",
                    request,
                    PythonAnalysisResponse.class);
            return response.getBody();
        } catch (HttpStatusCodeException e) {
            AnalysisErrorCode code = e.getStatusCode().isSameCodeAs(HttpStatus.UNPROCESSABLE_ENTITY)
                    ? rejectionCode(e.getResponseBodyAsString())
                    : AnalysisErrorCode.ANALYSIS_FAILED;
            throw new AnalysisFailedException(code, "Analysis service answered " + e.getStatusCode(), e);
        } catch (ResourceAccessException e) {
            AnalysisErrorCode code = isReadTimeout(e) ? AnalysisErrorCode.ANALYSIS_TIMEOUT : AnalysisErrorCode.ANALYSIS_FAILED;
            throw new AnalysisFailedException(code, "Analysis service unreachable or too slow", e);
        } catch (RestClientException e) {
            throw new AnalysisFailedException(AnalysisErrorCode.ANALYSIS_FAILED, "Analysis call failed", e);
        }
    }

    private static AnalysisErrorCode rejectionCode(String body) {
        try {
            JsonNode code = JSON.readTree(body).path("detail").path("code");
            if (code.isTextual()) {
                for (AnalysisErrorCode known : PYTHON_CODES) {
                    if (known.name().equals(code.asText())) {
                        return known;
                    }
                }
            }
        } catch (Exception ignored) {
            // Cuerpo que no es JSON: fallo genérico
        }
        return AnalysisErrorCode.ANALYSIS_FAILED;
    }

    // El servicio aceptó la conexión pero no contestó a tiempo (el timeout de conexión es otro fallo)
    private static boolean isReadTimeout(ResourceAccessException e) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof SocketTimeoutException) {
                String message = t.getMessage();
                return message == null || !message.toLowerCase(Locale.ROOT).contains("connect");
            }
        }
        return false;
    }
}
