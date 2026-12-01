package com.BEPerfectSquat.BEPerfectSquat.infrastructure.client;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestTemplate;

import com.BEPerfectSquat.BEPerfectSquat.domain.enums.AnalysisErrorCode;
import com.BEPerfectSquat.BEPerfectSquat.domain.enums.ExerciseType;
import com.BEPerfectSquat.BEPerfectSquat.domain.exception.AnalysisFailedException;
import com.BEPerfectSquat.BEPerfectSquat.domain.model.AnalysisParameters;
import com.BEPerfectSquat.BEPerfectSquat.infrastructure.client.dto.PythonAnalysisResponse;
import com.BEPerfectSquat.BEPerfectSquat.infrastructure.config.RestTemplateConfig;
import com.sun.net.httpserver.HttpServer;

class AnalysisClientTest {
    private MockRestServiceServer server;
    private AnalysisClient analysisClient;

    @BeforeEach
    void setUp() {
        RestTemplate restTemplate = new RestTemplate();
        server = MockRestServiceServer.bindTo(restTemplate).build();
        analysisClient = new AnalysisClient(restTemplate, "http://python");
    }

    private AnalysisFailedException analyzeExpectingFailure() {
        return assertThrows(AnalysisFailedException.class, () -> analysisClient.analyzeVideo(1L, "uploads/video.mp4",
                ExerciseType.SQUAT, AnalysisParameters.empty()));
    }

    private void respond422(String body) {
        server.expect(requestTo("http://python/analyze"))
                .andRespond(withStatus(HttpStatus.UNPROCESSABLE_ENTITY).contentType(MediaType.APPLICATION_JSON).body(body));
    }

    @Test
    void sendsJumpParametersAndReadsJumpResults() {
        server.expect(requestTo("http://python/analyze"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(jsonPath("$.sessionId").value(1))
                .andExpect(jsonPath("$.exerciseType").value("VERTICAL_JUMP"))
                .andExpect(jsonPath("$.bodyWeightKg").value(80.0))
                .andExpect(jsonPath("$.heightCm").value(180.0))
                .andRespond(withSuccess("""
                        {"sessionId": 1, "exerciseType": "VERTICAL_JUMP", "videoFps": 30.0, "lowFpsWarning": true,
                         "totalJumps": 1, "bestJumpHeightCm": 30.66, "avgJumpHeightCm": 30.66, "peakPowerW": 3429.8,
                         "fatigueIndex": 0.0, "reps": [],
                         "jumps": [{"jumpNumber": 1, "flightTime": 0.5, "heightFlightCm": 30.66,
                                    "takeoffVelocity": 2.45, "minKneeAngle": 95.0, "countermovementDepthCm": 22.1,
                                    "heightDisplacementCm": 26.5, "peakPowerW": 3429.8}]}
                        """, MediaType.APPLICATION_JSON));

        PythonAnalysisResponse response = analysisClient.analyzeVideo(1L, "uploads/video.mp4",
                ExerciseType.VERTICAL_JUMP, new AnalysisParameters(null, 80.0, 180.0));

        server.verify();
        assertTrue(response.getLowFpsWarning());
        assertEquals(1, response.getTotalJumps());
        assertEquals(30.66, response.getJumps().get(0).getHeightFlightCm());
    }

    @Test
    void sendsSquatWeight() {
        server.expect(requestTo("http://python/analyze"))
                .andExpect(jsonPath("$.exerciseType").value("SQUAT"))
                .andExpect(jsonPath("$.weightKg").value(100.0))
                .andRespond(withSuccess("""
                        {"sessionId": 1, "totalReps": 3, "validReps": 2, "reps": []}
                        """, MediaType.APPLICATION_JSON));

        PythonAnalysisResponse response = analysisClient.analyzeVideo(1L, "uploads/video.mp4",
                ExerciseType.SQUAT, new AnalysisParameters(100.0, null, null));

        server.verify();
        assertEquals(3, response.getTotalReps());
    }

    @ParameterizedTest
    @ValueSource(strings = {"VIDEO_TOO_LONG", "NO_VIDEO_TRACK", "VIDEO_UNREADABLE", "NO_PERSON_DETECTED", "ANALYSIS_TIMEOUT"})
    void rejectionCodeFromPythonIsKept(String code) {
        respond422("{\"detail\": {\"code\": \"" + code + "\", \"message\": \"some human text\"}}");

        AnalysisFailedException e = analyzeExpectingFailure();

        server.verify();
        assertEquals(AnalysisErrorCode.valueOf(code), e.getCode());
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{\"detail\": {\"code\": \"SOMETHING_NEW\", \"message\": \"x\"}}",
            "{\"detail\": {\"code\": \"ANALYSIS_INTERRUPTED\", \"message\": \"only the backend sets this one\"}}",
            "{\"detail\": \"El vídeo dura 90 s\"}",
            "{\"detail\": {\"message\": \"no code\"}}",
            "not json"})
    void unknownRejectionIsAGenericFailure(String body) {
        respond422(body);

        assertEquals(AnalysisErrorCode.ANALYSIS_FAILED, analyzeExpectingFailure().getCode());
    }

    @Test
    void serverErrorIsAGenericFailure() {
        server.expect(requestTo("http://python/analyze"))
                .andRespond(withServerError().contentType(MediaType.APPLICATION_JSON).body("{\"detail\": \"Analysis failed\"}"));

        assertEquals(AnalysisErrorCode.ANALYSIS_FAILED, analyzeExpectingFailure().getCode());
    }

    @Test
    void otherClientErrorWithACodeIsAGenericFailure() {
        server.expect(requestTo("http://python/analyze"))
                .andRespond(withStatus(HttpStatus.BAD_REQUEST).contentType(MediaType.APPLICATION_JSON)
                        .body("{\"detail\": {\"code\": \"VIDEO_TOO_LONG\"}}"));

        assertEquals(AnalysisErrorCode.ANALYSIS_FAILED, analyzeExpectingFailure().getCode());
    }

    @Test
    void readTimeoutIsAnAnalysisTimeout() throws Exception {
        // Real HTTP server that answers later than the configured read timeout
        HttpServer slow = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        slow.createContext("/analyze", exchange -> {
            try {
                Thread.sleep(3000);
                byte[] body = "{}".getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(200, body.length);
                exchange.getResponseBody().write(body);
            } catch (Exception ignored) {
                // The client already gave up
            } finally {
                exchange.close();
            }
        });
        slow.start();
        try {
            RestTemplate restTemplate = new RestTemplateConfig().restTemplate(1);
            AnalysisClient client = new AnalysisClient(restTemplate,
                    "http://127.0.0.1:" + slow.getAddress().getPort());

            AnalysisFailedException e = assertThrows(AnalysisFailedException.class,
                    () -> client.analyzeVideo(1L, "uploads/video.mp4", ExerciseType.SQUAT, AnalysisParameters.empty()));

            assertEquals(AnalysisErrorCode.ANALYSIS_TIMEOUT, e.getCode());
        } finally {
            slow.stop(0);
        }
    }

    @Test
    void unreachableServiceIsAGenericFailure() throws Exception {
        // A port nobody listens on: bound and released right away
        int port;
        try (java.net.ServerSocket probe = new java.net.ServerSocket(0)) {
            port = probe.getLocalPort();
        }
        AnalysisClient client = new AnalysisClient(new RestTemplateConfig().restTemplate(1), "http://127.0.0.1:" + port);

        AnalysisFailedException e = assertThrows(AnalysisFailedException.class,
                () -> client.analyzeVideo(1L, "uploads/video.mp4", ExerciseType.SQUAT, AnalysisParameters.empty()));

        assertEquals(AnalysisErrorCode.ANALYSIS_FAILED, e.getCode());
    }
}

