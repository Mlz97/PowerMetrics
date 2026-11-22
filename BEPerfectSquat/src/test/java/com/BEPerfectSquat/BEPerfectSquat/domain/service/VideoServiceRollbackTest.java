package com.BEPerfectSquat.BEPerfectSquat.domain.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.when;

import java.time.LocalDateTime;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.core.task.TaskRejectedException;
import org.springframework.mock.web.MockMultipartFile;

import com.BEPerfectSquat.BEPerfectSquat.domain.entity.AnalysisSession;
import com.BEPerfectSquat.BEPerfectSquat.domain.entity.Video;
import com.BEPerfectSquat.BEPerfectSquat.domain.enums.AnalysisSessionState;
import com.BEPerfectSquat.BEPerfectSquat.domain.exception.AnalysisBusyException;
import com.BEPerfectSquat.BEPerfectSquat.domain.model.AnalysisParameters;
import com.BEPerfectSquat.BEPerfectSquat.domain.repository.AnalysisSessionRepository;
import com.BEPerfectSquat.BEPerfectSquat.domain.repository.VideoRepository;
import com.BEPerfectSquat.BEPerfectSquat.infrastructure.service.StorageException;
import com.BEPerfectSquat.BEPerfectSquat.infrastructure.service.StorageService;

@SpringBootTest
/** Queue-full rollback against the real JPA mappings (H2): the mocks in VideoServiceTest cannot see cascades. */
class VideoServiceRollbackTest {
    @MockBean
    private AnalysisRunner analysisRunner;
    @MockBean
    private StorageService storageService;
    @Autowired
    private VideoService videoService;
    @Autowired
    private VideoRepository videoRepository;
    @Autowired
    private AnalysisSessionRepository sessionRepository;

    private AnalysisSession newSession() {
        AnalysisSession s = new AnalysisSession();
        s.setOwnerId("owner-probe");
        return sessionRepository.save(s);
    }

    @Test
    void undeletableFileKeepsOrphanRowForRetentionAndRetryWorks() {
        AnalysisSession s = newSession();
        MockMultipartFile file = new MockMultipartFile("file", "v.mp4", "video/mp4", "x".getBytes());
        AnalysisParameters params = new AnalysisParameters(80.0, null, null);
        when(storageService.store(any())).thenReturn("uploads/probe-1.mp4");
        doThrow(new TaskRejectedException("full")).when(analysisRunner).analyze(anyLong(), anyString(), any(), any());
        doThrow(new StorageException("cannot delete")).when(storageService).delete("uploads/probe-1.mp4");

        assertThrows(AnalysisBusyException.class, () -> videoService.saveVideo(s.getId(), "owner-probe", file, params));

        assertEquals(AnalysisSessionState.WAITING, sessionRepository.findById(s.getId()).orElseThrow().getState());
        assertNull(videoRepository.findBySession_Id(s.getId()));
        List<Video> expired = videoRepository.findByUploadedAtBeforeAndFilePathIsNotNull(LocalDateTime.now().plusDays(1));
        assertTrue(expired.stream().anyMatch(v -> "uploads/probe-1.mp4".equals(v.getFilePath()) && v.getSession() == null));

        // Retry with the same session once the queue has room
        reset(analysisRunner);
        when(storageService.store(any())).thenReturn("uploads/probe-2.mp4");
        Video saved = videoService.saveVideo(s.getId(), "owner-probe", file, params);
        assertNotNull(saved.getId());
        assertEquals("uploads/probe-2.mp4", videoRepository.findBySession_Id(s.getId()).getFilePath());
        assertEquals(AnalysisSessionState.PROCESSING, sessionRepository.findById(s.getId()).orElseThrow().getState());

        // Retention purges the orphan
        doNothing().when(storageService).delete(anyString());
        VideoRetentionJob job = new VideoRetentionJob(videoRepository, storageService, -2);
        assertTrue(job.purgeExpiredVideos() >= 1);
        assertTrue(videoRepository.findAll().stream().noneMatch(v -> "uploads/probe-1.mp4".equals(v.getFilePath())));
    }

    @Test
    void deletableFileRemovesTheRowSoTheSameSessionCanRetry() {
        AnalysisSession s = newSession();
        MockMultipartFile file = new MockMultipartFile("file", "v.mp4", "video/mp4", "x".getBytes());
        AnalysisParameters params = new AnalysisParameters(80.0, null, null);
        when(storageService.store(any())).thenReturn("uploads/probe-3.mp4");
        doThrow(new TaskRejectedException("full")).when(analysisRunner).analyze(anyLong(), anyString(), any(), any());

        assertThrows(AnalysisBusyException.class, () -> videoService.saveVideo(s.getId(), "owner-probe", file, params));

        assertEquals(AnalysisSessionState.WAITING, sessionRepository.findById(s.getId()).orElseThrow().getState());
        // The session's cascade must not resurrect the row: before the fix it survived pointing at the deleted file
        assertNull(videoRepository.findBySession_Id(s.getId()));
        assertTrue(videoRepository.findAll().stream().noneMatch(v -> "uploads/probe-3.mp4".equals(v.getFilePath())));

        reset(analysisRunner);
        when(storageService.store(any())).thenReturn("uploads/probe-4.mp4");
        videoService.saveVideo(s.getId(), "owner-probe", file, params);
        assertEquals("uploads/probe-4.mp4", videoRepository.findBySession_Id(s.getId()).getFilePath());
        assertEquals(AnalysisSessionState.PROCESSING, sessionRepository.findById(s.getId()).orElseThrow().getState());
    }
}
