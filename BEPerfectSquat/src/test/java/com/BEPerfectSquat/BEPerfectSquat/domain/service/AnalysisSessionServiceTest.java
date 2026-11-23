package com.BEPerfectSquat.BEPerfectSquat.domain.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.BEPerfectSquat.BEPerfectSquat.domain.entity.AnalysisSession;
import com.BEPerfectSquat.BEPerfectSquat.domain.entity.JumpDetail;
import com.BEPerfectSquat.BEPerfectSquat.domain.entity.Video;
import com.BEPerfectSquat.BEPerfectSquat.domain.enums.AnalysisErrorCode;
import com.BEPerfectSquat.BEPerfectSquat.domain.enums.AnalysisSessionState;
import com.BEPerfectSquat.BEPerfectSquat.domain.enums.ExerciseType;
import com.BEPerfectSquat.BEPerfectSquat.domain.exception.AnalysisSessionNotFoundException;
import com.BEPerfectSquat.BEPerfectSquat.domain.repository.AnalysisSessionRepository;
import com.BEPerfectSquat.BEPerfectSquat.infrastructure.client.dto.PythonAnalysisResponse;
import com.BEPerfectSquat.BEPerfectSquat.infrastructure.client.dto.PythonJumpDetail;
import com.BEPerfectSquat.BEPerfectSquat.infrastructure.service.StorageException;
import com.BEPerfectSquat.BEPerfectSquat.infrastructure.service.StorageService;

@ExtendWith(MockitoExtension.class)
class AnalysisSessionServiceTest {
    private static final String OWNER = "owner-a";

    @Mock
    private AnalysisSessionRepository analysisSessionRepository;

    @Mock
    private StorageService storageService;

    private AnalysisSession processingSessionWithVideo(String filePath) {
        AnalysisSession session = new AnalysisSession();
        session.setId(1L);
        session.setState(AnalysisSessionState.PROCESSING);
        Video video = new Video();
        video.setFilePath(filePath);
        video.setSession(session);
        session.setVideo(video);
        when(analysisSessionRepository.findById(1L)).thenReturn(Optional.of(session));
        return session;
    }

    private static PythonAnalysisResponse squatResult(String processedPath) {
        PythonAnalysisResponse response = new PythonAnalysisResponse();
        response.setTotalReps(3);
        response.setValidReps(2);
        response.setProcessedVideoFilePath(processedPath);
        return response;
    }

    @Test
    void finishedAnalysisDeletesBothVideosAndClearsTheirPaths() {
        AnalysisSession session = processingSessionWithVideo("/videos/a.mp4");
        when(analysisSessionRepository.save(session)).thenReturn(session);

        analysisSessionService.updateSessionWithResults(1L, squatResult("/videos/a_analyzed.mp4"));

        assertEquals(AnalysisSessionState.FINISHED, session.getState());
        assertEquals(3, session.getTotalReps());
        verify(storageService).delete("/videos/a.mp4");
        verify(storageService).delete("/videos/a_analyzed.mp4");
        assertNull(session.getVideo().getFilePath());
        assertNull(session.getVideo().getProcessedFilePath());
        verify(analysisSessionRepository).save(session);
    }

    @Test
    void filesAreKeptWhenSavingTheResultFails() {
        // Videos are deleted only once the result is stored: a failed save must not lose them
        processingSessionWithVideo("/videos/k.mp4");
        when(analysisSessionRepository.save(any(AnalysisSession.class))).thenThrow(new RuntimeException("db down"));

        assertThrows(RuntimeException.class,
                () -> analysisSessionService.updateSessionWithResults(1L, squatResult("/videos/k_analyzed.mp4")));

        verify(storageService, never()).delete(anyString());
    }

    @Test
    void filesAreKeptWhenSavingTheErrorFails() {
        processingSessionWithVideo("/videos/m.mp4");
        when(analysisSessionRepository.save(any(AnalysisSession.class))).thenThrow(new RuntimeException("db down"));

        assertThrows(RuntimeException.class,
                () -> analysisSessionService.markAsError(1L, AnalysisErrorCode.ANALYSIS_FAILED));

        verify(storageService, never()).delete(anyString());
    }

    @Test
    void undeletableAnnotatedVideoDoesNotChangeTheResultAndKeepsItsPathForRetention() {
        AnalysisSession session = processingSessionWithVideo("/videos/b.mp4");
        when(analysisSessionRepository.save(session)).thenReturn(session);
        doThrow(new StorageException("No se pudo borrar el archivo: /videos/b_analyzed.mp4"))
                .when(storageService).delete("/videos/b_analyzed.mp4");

        AnalysisSession saved = analysisSessionService.updateSessionWithResults(1L, squatResult("/videos/b_analyzed.mp4"));

        assertEquals(AnalysisSessionState.FINISHED, saved.getState());
        assertEquals(2, saved.getValidReps());
        assertNull(saved.getErrorCode());
        verify(storageService).delete("/videos/b.mp4");
        assertNull(saved.getVideo().getFilePath());
        assertEquals("/videos/b_analyzed.mp4", saved.getVideo().getProcessedFilePath());
    }

    @Test
    void undeletableOriginalDoesNotChangeTheResult() {
        AnalysisSession session = processingSessionWithVideo("/videos/c.mp4");
        when(analysisSessionRepository.save(session)).thenReturn(session);
        doThrow(new RuntimeException("disk gone")).when(storageService).delete("/videos/c.mp4");

        analysisSessionService.updateSessionWithResults(1L, squatResult(null));

        assertEquals(AnalysisSessionState.FINISHED, session.getState());
        assertEquals("/videos/c.mp4", session.getVideo().getFilePath());
        assertNull(session.getVideo().getProcessedFilePath());
        verify(analysisSessionRepository).save(session);
    }

    @Test
    void failedAnalysisDeletesTheUpload() {
        AnalysisSession session = processingSessionWithVideo("/videos/d.mp4");

        analysisSessionService.markAsError(1L, AnalysisErrorCode.VIDEO_UNREADABLE);

        assertEquals(AnalysisSessionState.ERROR, session.getState());
        assertEquals(AnalysisErrorCode.VIDEO_UNREADABLE, session.getErrorCode());
        verify(storageService).delete("/videos/d.mp4");
        assertNull(session.getVideo().getFilePath());
        verify(analysisSessionRepository).save(session);
    }

    @Test
    void undeletableUploadDoesNotChangeTheFailure() {
        AnalysisSession session = processingSessionWithVideo("/videos/e.mp4");
        session.getVideo().setProcessedFilePath("/videos/e_analyzed.mp4");
        // lenient: the annotated file is deleted first, with a different argument
        lenient().doThrow(new StorageException("No se pudo borrar el archivo: /videos/e.mp4"))
                .when(storageService).delete("/videos/e.mp4");

        analysisSessionService.markAsError(1L, AnalysisErrorCode.ANALYSIS_FAILED);

        assertEquals(AnalysisSessionState.ERROR, session.getState());
        assertEquals(AnalysisErrorCode.ANALYSIS_FAILED, session.getErrorCode());
        assertEquals("/videos/e.mp4", session.getVideo().getFilePath());
        verify(storageService).delete("/videos/e_analyzed.mp4");
        assertNull(session.getVideo().getProcessedFilePath());
        verify(analysisSessionRepository).save(session);
    }

    @InjectMocks
    private AnalysisSessionService analysisSessionService;

    @Test
    void listSessionsReturnsNewestFirst() {
        AnalysisSession newest = new AnalysisSession();
        newest.setId(2L);
        AnalysisSession oldest = new AnalysisSession();
        oldest.setId(1L);
        when(analysisSessionRepository.findAllByOwnerIdOrderByCreatedAtDesc(OWNER)).thenReturn(List.of(newest, oldest));

        List<AnalysisSession> sessions = analysisSessionService.listSessions(OWNER);

        assertEquals(List.of(newest, oldest), sessions);
    }

    @Test
    void createSessionStoresExerciseType() {
        when(analysisSessionRepository.save(any(AnalysisSession.class))).thenAnswer(inv -> inv.getArgument(0));

        AnalysisSession session = analysisSessionService.createSession(ExerciseType.VERTICAL_JUMP, OWNER);

        assertEquals(ExerciseType.VERTICAL_JUMP, session.getExerciseType());
        assertEquals(AnalysisSessionState.WAITING, session.getState());
        assertEquals(OWNER, session.getOwnerId());
    }

    @Test
    void getSessionByIdReturnsOwnSession() {
        AnalysisSession session = new AnalysisSession();
        session.setId(1L);
        session.setOwnerId(OWNER);
        when(analysisSessionRepository.findById(1L)).thenReturn(Optional.of(session));

        assertEquals(session, analysisSessionService.getSessionById(1L, OWNER));
    }

    @Test
    void getSessionByIdHidesAnotherOwnersSession() {
        AnalysisSession session = new AnalysisSession();
        session.setId(1L);
        session.setOwnerId("owner-b");
        when(analysisSessionRepository.findById(1L)).thenReturn(Optional.of(session));

        assertThrows(AnalysisSessionNotFoundException.class, () -> analysisSessionService.getSessionById(1L, OWNER));
    }

    @Test
    void getSessionByIdHidesSessionsWithoutOwner() {
        AnalysisSession session = new AnalysisSession();
        session.setId(1L);
        when(analysisSessionRepository.findById(1L)).thenReturn(Optional.of(session));

        assertThrows(AnalysisSessionNotFoundException.class, () -> analysisSessionService.getSessionById(1L, OWNER));
    }

    @Test
    void newSessionDefaultsToSquat() {
        assertEquals(ExerciseType.SQUAT, new AnalysisSession().getExerciseType());
    }

    @Test
    void updateSessionWithJumpResults() {
        AnalysisSession session = new AnalysisSession();
        session.setId(1L);
        session.setExerciseType(ExerciseType.VERTICAL_JUMP);
        session.setState(AnalysisSessionState.PROCESSING);
        Video video = new Video();
        session.setVideo(video);
        when(analysisSessionRepository.findById(1L)).thenReturn(Optional.of(session));
        when(analysisSessionRepository.save(session)).thenReturn(session);

        PythonJumpDetail jump = new PythonJumpDetail();
        jump.setJumpNumber(1);
        jump.setFlightTime(0.5);
        jump.setHeightFlightCm(30.66);
        jump.setTakeoffVelocity(2.45);
        jump.setCountermovementDepthCm(22.1);
        PythonAnalysisResponse response = new PythonAnalysisResponse();
        response.setProcessedVideoFilePath("uploads/video_analyzed.mp4");
        response.setVideoFps(30.0);
        response.setLowFpsWarning(true);
        response.setTotalJumps(1);
        response.setBestJumpHeightCm(30.66);
        response.setAvgJumpHeightCm(30.66);
        response.setPeakPowerW(3429.8);
        response.setFatigueIndex(0.0);
        response.setJumps(List.of(jump));

        analysisSessionService.updateSessionWithResults(1L, response);

        assertEquals(AnalysisSessionState.FINISHED, session.getState());
        assertEquals(30.0, session.getVideoFps());
        assertTrue(session.getLowFpsWarning());
        assertEquals(1, session.getTotalJumps());
        assertEquals(30.66, session.getBestJumpHeightCm());
        assertEquals(3429.8, session.getPeakPowerW());
        assertNull(session.getTotalReps());
        // The annotated video is deleted as soon as the analysis ends
        verify(storageService).delete("uploads/video_analyzed.mp4");
        assertNull(video.getProcessedFilePath());

        assertEquals(1, session.getJumpDetails().size());
        JumpDetail detail = session.getJumpDetails().get(0);
        assertEquals(30.66, detail.getHeightFlightCm());
        assertEquals(22.1, detail.getCountermovementDepthCm());
        assertEquals(session, detail.getSession());
    }

    @Test
    void markAsErrorSetsErrorState() {
        AnalysisSession session = new AnalysisSession();
        session.setId(1L);
        session.setState(AnalysisSessionState.PROCESSING);
        when(analysisSessionRepository.findById(1L)).thenReturn(Optional.of(session));

        analysisSessionService.markAsError(1L, AnalysisErrorCode.ANALYSIS_FAILED);

        assertEquals(AnalysisSessionState.ERROR, session.getState());
        verify(analysisSessionRepository).save(session);
    }

    @Test
    void markAsErrorStoresTheReason() {
        AnalysisSession session = new AnalysisSession();
        session.setId(1L);
        session.setState(AnalysisSessionState.PROCESSING);
        when(analysisSessionRepository.findById(1L)).thenReturn(Optional.of(session));

        analysisSessionService.markAsError(1L, AnalysisErrorCode.NO_PERSON_DETECTED);

        assertEquals(AnalysisSessionState.ERROR, session.getState());
        assertEquals(AnalysisErrorCode.NO_PERSON_DETECTED, session.getErrorCode());
        verify(analysisSessionRepository).save(session);
    }

    @Test
    void markAsErrorFailsForUnknownSession() {
        when(analysisSessionRepository.findById(99L)).thenReturn(Optional.empty());

        assertThrows(AnalysisSessionNotFoundException.class, () -> analysisSessionService.markAsError(99L, AnalysisErrorCode.ANALYSIS_FAILED));
    }
}
